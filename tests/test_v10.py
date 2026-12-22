import json
import unittest
from engine import cached_messages, context, japanese_history, japanese_reply, JAPANESE_ROLE

def stream(question,cue,parts):
    def packets():
        for part in parts:
            row={'choices':[{'delta':{'content':part}}]}
            yield b'data: '+json.dumps(row).encode()
        yield b'data: [DONE]'
    return list(japanese_reply(packets(),question,cue))

class StreamingTests(unittest.TestCase):
    def test_early_preamble(self):
        out=stream('好き？',33,['【轻笑】雨の音？','うん、いいね。','｜嗯，挺好听的。'])
        cues=[item for item in out if 'speech' in item]
        self.assertEqual(cues,[{'speech':'雨の音？うん、いいね。','early':True}])
        self.assertEqual(out[-2]['text'],cues[0]['speech'])
        self.assertEqual(out[-2]['subtitle'],'嗯，挺好听的。')
    def test_protected(self):
        out=stream('好累，想安静一会',39,['【轻笑】ふふっ、そばにいるよ。','｜我就在你身旁。'])
        self.assertEqual(out[0],{'mood':'心疼'})
        self.assertFalse(next(o['early'] for o in out if 'speech' in o))
        self.assertNotIn('ふふ',out[-2]['text'])
        out=stream('疲れた',39,['【微笑】乾杯しよう。','｜干杯吧。'])
        self.assertFalse(any('speech' in o for o in out))
        self.assertNotIn('乾杯',out[-2]['text'])
    def test_context_cache(self):
        rows=[dict(role='user',content='今日は雨。'),dict(role='assistant',content='うん。'),dict(role='user',content='前に何を話した？')]
        h=context(rows,33,[{'label':'喜欢','value':'茉莉花茶'}])
        japanese_history(h,dict(noDrink=True,thread='周六去图书馆'))
        result=cached_messages(h)
        self.assertEqual(result[0]['content'],JAPANESE_ROLE+'\n')
        self.assertEqual(result[1:-2],h[1:-1])
        self.assertIn('茉莉花茶',result[-2]['content'])
        self.assertIn('周六去图书馆',result[-2]['content'])
        self.assertEqual(result[-1],rows[-1])
