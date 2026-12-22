"""Exercise the adapter using only a temporary file and a loopback fake service."""
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from provider import Provider, ProviderError
from engine import unpack

KEY = 'fake-test-token-12345'


class Gateway(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def handle(self):
        try:
            super().handle()
        except (ConnectionResetError, BrokenPipeError, ConnectionAbortedError):
            # Interruption tests intentionally close the browser-side connection.
            pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        self.server.calls.append((self.path, self.headers.get('Authorization'), body))
        model = body['model']
        if model in ('401', '302', '429'):
            self.send_response(int(model))
            self.send_header('Location', '/v1/other')
            self.end_headers()
            self.wfile.write(KEY.encode())
            return
        stream = body['stream'] and model != 'json'
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream' if stream else 'application/json')
        if model == 'chunked':
            self.send_header('Transfer-Encoding', 'chunked')
        self.end_headers()
        if not stream:
            self.wfile.write(json.dumps({'choices': [{'message': {'content': '【开心】你好。'}}]}).encode())
            return
        if model == 'bad':
            self.wfile.write(b'data: {not valid json}\n')
            return
        if model == 'empty':
            self.wfile.write(b'data: [DONE]\n')
            return
        if model == 'chunked':
            data = 'data: {"choices":[{"delta":{"content":"【温柔】早安。"}}]}\n\ndata: [DONE]\n\n'.encode()
            split = data.index('温'.encode()) + 1
            for chunk in [data[:split], data[split:]]:
                self.wfile.write(b'%x\r\n' % len(chunk) + chunk + b'\r\n')
                if chunk == data[:split]:
                    self.wfile.flush()
                    time.sleep(.33)
            self.wfile.write(b'0\r\n\r\n')
            return
        self.wfile.write(b': heartbeat\n\ndata: {"choices":[{"delta":{"role":"assistant"}}]}\n\n')
        parts = ['【微笑】', 'おかえり。', '｜欢迎回来。'] if model != 'echo' else [KEY[:8], KEY[8:]]
        for word in parts:
            packet = {'choices': [{'delta': {'content': word}}]}
            self.wfile.write(b'data: ' + json.dumps(packet, ensure_ascii=False).encode() + b'\n\n')
        if model == 'wait':
            self.wfile.flush()
            self.server.started.set()
            self.server.resume.wait(6)
        elif model == 'finish':
            self.wfile.write(b'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n')
        elif model != 'cutoff':
            self.wfile.write(b'data: [DONE]\n\n')

    def do_GET(self):
        self.server.calls.append((self.path, self.headers.get('Authorization'), None))
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps({'data': [{'id': model} for model in ('a', 'b', 'a', KEY)]}).encode())


class ProviderTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.api = ThreadingHTTPServer(('127.0.0.1', 0), Gateway)
        cls.root = 'http://127.0.0.1:' + str(cls.api.server_port)
        cls.api.started = threading.Event()
        cls.api.resume = threading.Event()
        cls.worker = threading.Thread(target=cls.api.serve_forever, daemon=True)
        cls.worker.start()

    @classmethod
    def tearDownClass(cls):
        cls.api.resume.set()
        cls.api.shutdown()
        cls.worker.join(2)
        cls.api.server_close()

    def setUp(self):
        self.api.calls = []
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.file = Path(self.folder.name) / 'nested' / 'test.bin'
        self.store = Provider(self.file)
        self.addCleanup(self.store.close)
        self.base = dict(baseUrl=self.root, modelId='test-model', key=KEY)

    def test_config_is_private_and_revision_is_bound_to_address(self):
        original = self.store.configure(self.base)
        self.assertEqual(original['baseUrl'], self.root + '/v1')
        self.assertTrue(original['hasKey'])
        self.assertFalse(original['remember'])
        self.assertFalse(original['shareMemory'])
        self.assertNotIn(KEY, str(original))
        self.assertFalse(self.file.exists())
        changed = dict(keepKey=True, baseUrl=self.root + '/v1/chat/completions/', modelId='another')
        with self.assertRaises(ProviderError):
            self.store.configure(changed)
        changed.update(revision=original['revision'])
        for other in ('https://example.invalid/v1', self.root + '/other'):
            with self.assertRaises(ProviderError):
                self.store.test(dict(changed, baseUrl=other))
        self.assertEqual(self.api.calls, [])
        cfg = self.store.get(original['revision'])
        self.assertNotIn(KEY, repr(cfg))
        saved = self.store.configure(changed)
        self.assertNotEqual(original['revision'], saved['revision'])
        self.assertTrue(saved['hasKey'])
        with self.assertRaises(ProviderError):
            self.store.get(original['revision'])
        with self.assertRaises(ProviderError):
            list(self.store.chat(cfg, [], 'old'))
        self.assertFalse(self.store.forget()['hasKey'])

    def test_address_rules(self):
        for url in ('file:///a', 'https://user:pw@host', 'http://not-localhost',
                    'http://127.0.0.1.example', 'http://[::2]', 'http://host:9000',
                    'https://host/v1?api_key=123', 'https://host/#abc', 'http://127.0.0.1:99999',
                    'https://bad\nhost/v1', 'https://host/../chat', 'https://host\\@other'):
            with self.subTest(url=url), self.assertRaises(ProviderError):
                self.store.configure(dict(self.base, baseUrl=url))
        for url, expected in [('HTTPS://EXAMPLE.INVALID:443/', 'https://example.invalid/v1'),
                              ('http://[::1]:80/other/', 'http://[::1]/other'),
                              ('http://localhost:11434/v1/', 'http://localhost:11434/v1')]:
            self.assertEqual(self.store.configure(dict(self.base, baseUrl=url))['baseUrl'], expected)
        for changes in (dict(modelId=''), dict(shareMemory='false'), dict(key='key\r\nX: x')):
            with self.assertRaises(ProviderError):
                self.store.configure(dict(self.base, **changes))
        self.assertFalse(self.api.calls)

    @unittest.skipUnless(os.name == 'nt', 'Windows DPAPI')
    def test_dpapi_roundtrip_and_revocation(self):
        info = self.store.configure(dict(self.base, remember=True, shareMemory=True))
        raw = self.file.read_bytes()
        for text in (KEY, info['baseUrl'], info['modelId'], info['revision']):
            self.assertNotIn(text.encode(), raw)
        other = Provider(self.file)
        self.assertEqual(other.public(), info)
        self.assertTrue(other.get(info['revision']).shareMemory)
        self.assertTrue(other.test(dict(self.base, key='', keepKey=True, revision=info['revision']))['ok'])
        self.assertEqual(self.api.calls[-1][1], 'Bearer ' + KEY)
        other.configure(self.base)
        self.assertFalse(self.file.exists())
        other.configure(dict(self.base, remember=True))
        other.forget()
        self.assertFalse(self.file.exists())

    def test_damage_and_failure_never_store_plaintext(self):
        self.file.parent.mkdir()
        self.file.write_bytes(b'not an encrypted profile')
        other = Provider(self.file)
        self.assertIn('warning', other.public())
        self.assertFalse(other.public()['hasKey'])
        with patch('provider._protect', side_effect=OSError(KEY)), self.assertRaises(ProviderError) as err:
            other.configure(dict(self.base, remember=True))
        self.assertNotIn(KEY, str(err.exception))
        self.assertFalse(other.public()['hasKey'])
        self.assertEqual(self.file.read_bytes(), b'not an encrypted profile')
        other.forget()
        self.assertFalse(self.file.exists())

    def test_probe_and_models_are_ephemeral(self):
        old = self.store.public()
        opts = dict(self.base, modelId='', baseUrl=self.root + '/vendor/v1/chat/completions')
        self.assertEqual(self.store.models(opts), {'models': ['a', 'b']})
        self.assertEqual(self.api.calls[0][:2], ('/vendor/v1/models', 'Bearer ' + KEY))
        self.assertEqual(self.store.test(dict(self.base, key='', remember=True)), {'ok': True})
        path, auth, data = self.api.calls[-1]
        self.assertEqual(path, '/v1/chat/completions')
        self.assertIsNone(auth)
        self.assertEqual(data['messages'], [{'role': 'user', 'content': 'Reply with only OK.'}])
        self.assertEqual(self.store.public(), old)
        self.assertFalse(self.file.exists())

    def test_sse_and_nonstream_are_engine_compatible(self):
        for model, stream in [('json', True), ('test', False), ('test', True), ('finish', True)]:
            cfg = self.store.configure(dict(self.base, baseUrl=self.root + '/chat/completions',
                                            modelId=model, stream=stream))
            turns = [{'role': 'user', 'content': '你好'}]
            frames = list(unpack(self.store.chat(self.store.get(cfg['revision']), turns, 'test')))
            path, auth, data = self.api.calls[-1]
            self.assertEqual(path, '/chat/completions')
            self.assertEqual(auth, 'Bearer ' + KEY)
            self.assertEqual(data, {'model': model, 'messages': turns, 'stream': stream})
            self.assertEqual(frames[-1], {'done': True})
            self.assertEqual(frames[-2]['text'], 'おかえり。｜欢迎回来。' if stream and model != 'json' else '你好。')

    def test_reject_redirects_truncated_or_erroneous_streams(self):
        for code in ('302', '401', '429', 'bad', 'cutoff', 'empty', 'echo'):
            n = len(self.api.calls)
            with self.subTest(code=code), self.assertRaises(ProviderError) as err:
                self.store.test(dict(self.base, modelId=code))
            self.assertNotIn(KEY, str(err.exception))
            self.assertEqual(len(self.api.calls), n + 1)
            self.assertFalse(self.store.public()['hasKey'])

    def test_chunked_utf8_survives_slow_delivery(self):
        state = self.store.configure(dict(self.base, modelId='chunked'))
        cfg = self.store.get(state['revision'])
        frames = list(unpack(self.store.chat(cfg, [], 'slow')))
        self.assertEqual(frames, [{'mood': '温柔'}, {'text': '早安。'}, {'done': True}])

    def test_discard_buffered_tokens_after_cancel(self):
        state = self.store.configure(self.base)
        stream = self.store.chat(self.store.get(state['revision']), [], 'buffered')
        self.assertTrue(next(stream).startswith(b'data: '))
        self.store.cancel('buffered')
        with self.assertRaises(ProviderError):
            next(stream)

    def test_cancel_interrupts_stream(self):
        state = self.store.configure(dict(self.base, modelId='wait'))
        cfg = self.store.get(state['revision'])
        result = []
        def run():
            try:
                result.extend(self.store.chat(cfg, [], 'hold'))
            except ProviderError:
                result.append(b'stopped')
        consumer = threading.Thread(target=run, daemon=True)
        consumer.start()
        try:
            self.assertTrue(self.api.started.wait(3))
            self.store.cancel('other')
            self.assertTrue(consumer.is_alive())
            self.store.cancel('hold')
            consumer.join(2)
            self.assertFalse(consumer.is_alive())
            self.assertEqual(result[-1], b'stopped')
        finally:
            self.api.resume.set()
            consumer.join(2)
