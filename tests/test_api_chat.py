"""No paid requests. The replay model exercises the same adaptation as a live API."""
import json
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from api_chat import api_answer
from provider import ProviderError
from engine import ModelError


class Replay:
    def __init__(self, *chunks, share=False):
        self.chunks = chunks
        self.share = share
        self.history = None

    def get(self, revision):
        if revision != "current":
            raise ProviderError("已更换配置")
        return SimpleNamespace(shareMemory=self.share)

    def chat(self, cfg, history, rid):
        self.history = history
        for text in self.chunks:
            yield b"data: " + json.dumps({"choices":[{"delta":{"content":text}}]}).encode()
        yield b"data: [DONE]"


class TestApiChat(unittest.TestCase):
    def setUp(self):
        self.body = {
            "revision":"current", "id":"example-1", "cue":33,
            "messages":[{"role":"user", "content":"今日は何をしてたの？"}],
            "scene":{"language":"ja", "thread":"约定甲", "last":"随笔乙", "clock":"时刻丙"},
            "memory":[{"label":"称呼", "value":"客人丁"}]
        }

    def test_streamed_phrases_do_not_hit_speech_twice(self):
        provider = Replay("【温","柔】あのね、今日はね。","一緒にいたいの。","｜","我今天想和你一起。")
        packets = list(api_answer(provider,self.body))
        self.assertEqual(packets[0],{"mood":"温柔"})
        self.assertEqual([p["speech"] for p in packets if "speech" in p],["あのね、今日はね。一緒にいたいの。"])
        self.assertEqual(packets[-2]["subtitle"],"我今天想和你一起。")
        self.assertTrue(packets[-1]["done"])
        self.assertNotIn("ローカルAI",provider.history[0]["content"])

    def test_caption_formats_and_private_reasoning(self):
        for sep in (" | ", "｜中文：", "\n中文翻译："):
            p = Replay("<think>private","</think>【微笑】おはよう。"+sep+"早上好。")
            rows = list(api_answer(p,self.body))
            self.assertNotIn("private",str(rows))
            self.assertEqual(rows[-2],{"text":"おはよう。","subtitle":"早上好。"})

    def test_server_checks_memory_even_if_the_client_includes_it(self):
        for lang in ("ja","zh"):
            self.body["scene"]["language"]=lang
            for consent in (False,True):
                p=Replay("【微笑】あら。｜哎呀。",share=consent)
                list(api_answer(p,self.body))
                for word in ("约定甲","随笔乙","客人丁"):
                    self.assertEqual(word in str(p.history),consent)
                if not consent:self.assertNotIn("时刻丙",str(p.history))
                self.assertNotIn("本地AI",str(p.history))

    def test_diary_and_check_in_require_separate_consent(self):
        for kind in ("diary","reach"):
            self.body["scene"]["job"]=kind
            for memory,background in ((False,False),(True,False),(False,True)):
                self.body["background"]=background
                model=Replay("【温柔】你好。",share=memory)
                with self.assertRaises(ProviderError):
                    list(api_answer(model,self.body))
                self.assertIsNone(model.history)
            self.body["background"]=True
            model=Replay("【微笑】那家伙说明天要带绘本见编辑。我也跟着紧张起来了。",share=True)
            rows=list(api_answer(model,self.body))
            self.assertTrue(rows[-1]["done"])
            self.assertNotIn("客人丁",str(model.history))
            self.assertNotIn("随笔乙",str(model.history))

    def test_stale_settings_invalid_history_and_restricted_jobs_send_nothing(self):
        for replacement,error in ((dict(revision="old"),ProviderError),
                                  (dict(messages=[dict(role="system",content="invalid")]),ModelError),
                                  (dict(scene=dict(job="dub"),background=True),ProviderError)):
            model=Replay("【微笑】唔。",share=True)
            with self.assertRaises(error):
                list(api_answer(model,{**self.body,**replacement}))
            self.assertIsNone(model.history)
