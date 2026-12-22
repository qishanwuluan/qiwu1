"""Local, opt-in OpenAI-compatible Chat Completions client. No prompt or key logging."""
import ctypes
import http.client
import io
import ipaddress
import json
import os
import re
import secrets
import ssl
import tempfile
import threading
import time
from contextlib import contextmanager
from dataclasses import asdict, dataclass, field
from pathlib import Path
from urllib.parse import quote, urlsplit


class ProviderError(Exception):
    """Only safe, locally authored messages may cross the UI boundary."""


def _protect(data, decrypt=False):
    """Windows user-bound DPAPI. Never fall back to plaintext storage."""
    if os.name != 'nt':
        raise OSError('DPAPI unavailable')

    class Blob(ctypes.Structure):
        _fields_ = [('size', ctypes.c_ulong), ('data', ctypes.c_void_p)]

    source = ctypes.create_string_buffer(data)
    src = Blob(len(data), ctypes.addressof(source))
    out = Blob()
    lib = ctypes.WinDLL('crypt32', use_last_error=True)
    fn = lib.CryptUnprotectData if decrypt else lib.CryptProtectData
    fn.argtypes = [ctypes.POINTER(Blob), ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p,
                   ctypes.c_void_p, ctypes.c_ulong, ctypes.POINTER(Blob)]
    # CRYPTPROTECT_UI_FORBIDDEN; machine-wide decryption is deliberately disabled.
    if not fn(ctypes.byref(src), None, None, None, None, 1, ctypes.byref(out)):
        raise OSError('DPAPI failed')
    try:
        return ctypes.string_at(out.data, out.size)
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(out.data))


def _text(value, length, label):
    if (not isinstance(value, str) or len(value) > length or
            re.search(r'[\x00-\x1f\x7f\ud800-\udfff]', value)):
        raise ProviderError('请检查' + label + '的长度和格式。')
    return value.strip()


_SUFFIX = '/chat/completions'


def _base(value):
    raw = _text(value, 2048, '接口地址')
    try:
        url = urlsplit(raw)
        if (url.scheme not in ('http', 'https') or not url.hostname or url.port == 0
                or re.search(r'[\s?#\\]', raw) or '@' in url.netloc or '%' in url.netloc):
            raise ValueError
        host = url.hostname.encode('idna').decode().lower()
        local = host == 'localhost'
        try:
            ip = ipaddress.ip_address(host)
        except ValueError:
            if not re.fullmatch(r'[a-z0-9._-]+', host):
                raise ValueError
        else:
            local = ip.is_loopback
            host = f'[{ip}]' if ip.version == 6 else str(ip)
        if url.scheme == 'http' and not local:
            raise ProviderError('远程接口请使用 HTTPS。只有本机回环地址可使用 HTTP。')
        if url.port and url.port != (443 if url.scheme == 'https' else 80):
            host += f':{url.port}'
        path = url.path.rstrip('/') or '/v1'
        if path != _SUFFIX:
            path = path.removesuffix(_SUFFIX)
        if any(part in ('.', '..') for part in path.split('/')):
            raise ValueError
        return url.scheme + '://' + host + quote(path, safe='/:%-._~')
    except (ValueError, UnicodeError):
        raise ProviderError('请填写含协议的接口地址，不要包含用户名、密钥、查询参数或片段。') from None


@dataclass(frozen=True)
class _Config:
    baseUrl: str = ''
    modelId: str = ''
    key: str = field(default='', repr=False)
    remember: bool = False
    stream: bool = True
    shareMemory: bool = False
    revision: str = field(default_factory=lambda: secrets.token_urlsafe(24))


_STATUS = {
    400: '接口拒绝了请求。请核对模型 ID、聊天格式和流式设置。',
    401: 'API 密钥验证失败，请检查密钥。',
    403: '没有使用该模型或接口的权限。',
    404: '找不到接口或模型，请核对地址、路径和模型 ID。',
    405: '接口不支持该操作。若无法获取列表，请手动填写模型 ID。',
    429: '接口请求过多或额度不足，请检查额度或稍后再试。',
}
_FORMAT = '接口返回格式不兼容，请使用支持 Chat Completions 的服务。'
_CHANGED = '接口配置已更改，请刷新页面后再试。'
_LIMIT = 2 * 1024 * 1024


class _Reader(io.RawIOBase):
    """Windows shutdown() alone may not wake a request waiting in recv().
    Poll raw reads, never retry a timed-out BufferedReader (it can lose data).
    """
    def __init__(self, sock, request):
        self.sock = sock
        self.request = request
        # Preserve HTTPResponse's socket ownership across HTTP/1.0 disconnect.
        self.lease = sock.makefile('rb', buffering=0)
        sock.settimeout(.15)

    def makefile(self, mode):
        return io.BufferedReader(self)

    def readable(self):
        return True

    def readinto(self, buffer):
        while not self.request['cancelled']:
            if time.monotonic() >= self.request['deadline']:
                raise TimeoutError
            try:
                return self.sock.recv_into(buffer)
            except TimeoutError:
                continue
        raise ProviderError('请求已停止。')

    def close(self):
        self.lease.close()
        super().close()


def _event(data):
    if not isinstance(data, dict) or data.get('error'):
        raise ProviderError('接口返回错误，请检查模型和访问权限。')
    choices = data.get('choices')
    if not choices and ('usage' in data or choices == []):
        return '', False
    if not isinstance(choices, list) or not choices or not isinstance(choices[0], dict):
        raise ProviderError(_FORMAT)
    item = choices[0]
    packet = item.get('delta') or item.get('message') or {}
    if not isinstance(packet, dict):
        raise ProviderError(_FORMAT)
    value = packet.get('content') or ''
    if isinstance(value, list):
        value = ''.join(p['text'] for p in value if isinstance(p, dict) and isinstance(p.get('text'), str))
    if not isinstance(value, str) or re.search(r'[\ud800-\udfff]', value):
        raise ProviderError(_FORMAT)
    if item.get('finish_reason') in ('length', 'content_filter', 'tool_calls', 'function_call'):
        raise ProviderError('模型没有完成文字回复，请更换模型或缩短消息。')
    return value, bool(item.get('finish_reason'))


def _events(response):
    """Accept SSE, or a single JSON reply even if a gateway ignores stream=true."""
    remaining = _LIMIT
    while True:
        line = response.readline(min(remaining, 256 * 1024) + 1)
        if not line:
            raise ProviderError('接口回复中断，请重试或关闭流式接收。')
        remaining -= len(line)
        if remaining < 0 or len(line) > 256 * 1024:
            raise ProviderError('接口返回内容过长。')
        line = line.removeprefix(b'\xef\xbb\xbf').strip()
        if not line or line.startswith((b':', b'event:', b'id:', b'retry:')):
            continue
        if line.startswith(b'{'):
            rest = response.read(remaining + 1)
            if len(rest) > remaining:
                raise ProviderError('接口返回内容过长。')
            value, _ = _event(json.loads(line + rest))
            yield value
            return
        if not line.startswith(b'data:'):
            raise ProviderError(_FORMAT)
        data = line[5:].strip()
        if data == b'[DONE]':
            return
        value, finished = _event(json.loads(data))
        if value:
            yield value
        if finished:
            return


class Provider:
    def __init__(self, path=None):
        self.path = Path(path) if path is not None else (
            Path(os.environ.get('LOCALAPPDATA') or Path.home()) / 'NightTalk' / '1.0' / 'provider.bin')
        self._lock = threading.RLock()
        self._active = {}
        self._closed = False
        self._cfg = _Config()
        self._warning = ''
        try:
            with self.path.open('rb') as f:
                saved = json.loads(_protect(f.read(65536), decrypt=True))
            if (not isinstance(saved, dict) or saved.get('remember') is not True
                    or not isinstance(saved.get('revision'), str)
                    or not re.fullmatch('[a-zA-Z0-9_-]{32}', saved['revision'])):
                raise ValueError
            self._cfg = self._parse(saved, restoring=True)
        except FileNotFoundError:
            pass
        except (OSError, ValueError, ProviderError, RecursionError):
            self._warning = '无法读取此 Windows 账户的接口配置，请重新填写或清除。'

    def public(self):
        with self._lock:
            cfg = self._cfg
            info = dict(baseUrl=cfg.baseUrl, modelId=cfg.modelId, hasKey=bool(cfg.key),
                        remember=cfg.remember, stream=cfg.stream, shareMemory=cfg.shareMemory,
                        revision=cfg.revision)
            if self._warning:
                info['warning'] = self._warning
            return info

    def _parse(self, body, listing=False, restoring=False):
        if not isinstance(body, dict):
            raise ProviderError('请检查接口配置。')
        for k in ('shareMemory', 'remember', 'keepKey', 'stream'):
            if k in body and not isinstance(body[k], bool):
                raise ProviderError('请检查接口选项。')
        base = _base(body.get('baseUrl'))
        model = _text(body.get('modelId', ''), 256, '模型 ID')
        if not listing and not model:
            raise ProviderError('请输入模型 ID。')
        key = _text(body.get('key', ''), 4096, 'API 密钥')
        if not re.fullmatch(r'[!-~]*', key):
            raise ProviderError('请检查 API 密钥，去掉空格和多余字符。')
        with self._lock:
            old = self._cfg
            if not restoring and 'revision' in body and body['revision'] != old.revision:
                raise ProviderError(_CHANGED)
            if body.get('keepKey'):
                if restoring or key or not old.key or old.revision != body.get('revision') or base != old.baseUrl:
                    raise ProviderError('接口地址或配置已变化，请重新输入密钥。')
                key = old.key
        if key and (model == key or len(key) >= 8 and (key in base or key in model)):
            raise ProviderError('请仅在密钥栏中填写 API 密钥。')
        return _Config(base, model, key, body.get('remember', False), body.get('stream', True),
                       body.get('shareMemory', False), body['revision'] if restoring else secrets.token_urlsafe(24))

    def get(self, revision):
        with self._lock:
            if not self._cfg.modelId:
                raise ProviderError('尚未配置接口，请打开设置。')
            if self._cfg.revision != revision:
                raise ProviderError(_CHANGED)
            return self._cfg

    def _save(self, cfg):
        try:
            if cfg.remember:
                encrypted = _protect(json.dumps(asdict(cfg), ensure_ascii=False).encode())
                self.path.parent.mkdir(parents=True, exist_ok=True)
                f = tempfile.NamedTemporaryFile(dir=self.path.parent, delete=False)
                try:
                    with f:
                        f.write(encrypted)
                    os.replace(f.name, self.path)
                finally:
                    Path(f.name).unlink(missing_ok=True)
            else:
                self.path.unlink(missing_ok=True)
        except OSError:
            raise ProviderError('Windows 无法保存或清除加密配置。请检查本机账户和目录权限。') from None
        self._cfg = cfg
        self._warning = ''
        for rid in list(self._active):
            self.cancel(rid)
        return self.public()

    def configure(self, body):
        with self._lock:
            return self._save(self._parse(body))

    def forget(self):
        with self._lock:
            return self._save(_Config())

    def cancel(self, rid):
        with self._lock:
            request = self._active.get(rid)
            if request is not None:
                request['cancelled'] = True

    def close(self):
        with self._lock:
            self._closed = True
            for rid in list(self._active):
                self.cancel(rid)
            self._cfg = _Config()

    @contextmanager
    def _request(self, cfg, payload, rid=None):
        url = urlsplit(cfg.baseUrl)
        base = url.path.removesuffix(_SUFFIX)
        host = url.hostname
        if url.scheme == 'https':
            conn = http.client.HTTPSConnection(host, url.port, timeout=12)
        else:
            # Never resolve localhost through an external name service.
            conn = http.client.HTTPConnection('127.0.0.1' if host == 'localhost' else host, url.port, timeout=12)
        headers = {'Accept': 'application/json'}
        if cfg.key:
            headers['Authorization'] = 'Bearer ' + cfg.key
        data = None
        if payload is not None:
            headers['Content-Type'] = 'application/json'
            if cfg.stream:
                headers['Accept'] = 'text/event-stream, application/json'
            data = json.dumps(payload, ensure_ascii=False).encode()
        request = {'cancelled': False, 'deadline': time.monotonic() + (100 if rid else 28)}
        slot = rid or secrets.token_hex(16)
        with self._lock:
            if self._closed or rid is not None and cfg is not self._cfg:
                raise ProviderError(_CHANGED)
            if slot in self._active:
                raise ProviderError('请求正在进行，请稍后再试。')
            self._active[slot] = request
        try:
            conn.connect()
            with self._lock:
                if request['cancelled']:
                    raise ProviderError('请求已停止。')
            if data is None:
                conn.request('GET', base + '/models', headers=headers)
            else:
                conn.request('POST', base + _SUFFIX, body=data, headers=headers)
            conn.response_class = lambda sock, **kw: http.client.HTTPResponse(_Reader(sock, request), **kw)
            with conn.getresponse() as response:
                if request['cancelled']:
                    raise ProviderError('请求已停止。')
                if 300 <= response.status < 400:
                    raise ProviderError('接口要求重定向，请直接填写最终地址。')
                if response.status != 200:
                    raise ProviderError(_STATUS.get(response.status, f'接口返回 HTTP {response.status}，请检查服务状态。'))
                yield response, request
        except ssl.SSLError:
            raise ProviderError('HTTPS 连接验证失败，请检查接口地址和证书。') from None
        except TimeoutError:
            raise ProviderError('接口响应超时，请稍后重试。') from None
        except (OSError, http.client.HTTPException):
            raise ProviderError('接口连接失败或中断，请检查地址和服务状态。') from None
        except (ValueError, RecursionError):
            raise ProviderError(_FORMAT) from None
        finally:
            with self._lock:
                self._active.pop(slot, None)
            conn.close()

    def models(self, body):
        cfg = self._parse(body, listing=True)
        with self._request(cfg, None) as (response, _):
            raw = response.read(_LIMIT + 1)
            if len(raw) > _LIMIT:
                raise ProviderError('模型列表过长，请手动填写模型 ID。')
            obj = json.loads(raw)
            if not isinstance(obj, dict) or not isinstance(obj.get('data'), list):
                raise ProviderError('获取模型列表失败，请手动填写模型 ID。')
            ids = {}
            for entry in obj['data']:
                name = entry.get('id') if isinstance(entry, dict) else None
                if isinstance(name, str) and 0 < len(name) <= 256 and not (cfg.key and cfg.key in name):
                    name = _text(name, 256, '模型 ID')
                    if name:
                        ids[name] = None
                if len(ids) >= 1000:
                    break
            return {'models': list(ids)}

    def _tokens(self, cfg, messages, rid=None):
        payload = {'messages': messages, 'model': cfg.modelId, 'stream': cfg.stream}
        with self._request(cfg, payload, rid) as (response, request):
            seen = False
            suffix = ''
            for text in _events(response):
                if request['cancelled']:
                    raise ProviderError('请求已停止。')
                if cfg.key:
                    if cfg.key in suffix + text:
                        raise ProviderError('接口返回异常，请检查服务。')
                    suffix = (suffix + text)[1-len(cfg.key):] if len(cfg.key) > 1 else ''
                seen |= bool(text.strip())
                yield text
            if request['cancelled']:
                raise ProviderError('请求已停止。')
            if not seen:
                raise ProviderError('接口没有返回文字，请确认选择了对话模型。')

    def test(self, body):
        cfg = self._parse(body)
        for _ in self._tokens(cfg, [{'role': 'user', 'content': 'Reply with only OK.'}]):
            pass
        return {'ok': True}

    def chat(self, cfg, messages, rid):
        for text in self._tokens(cfg, messages, rid):
            event = {'choices': [{'delta': {'content': text}}]}
            yield b'data: ' + json.dumps(event, ensure_ascii=False).encode()
        yield b'data: [DONE]'
