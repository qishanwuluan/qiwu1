import json,unittest
from engine import short_exchange,japanese_reply
from speech import AUDITIONS,QUICK,VOICE
import wave

class VoiceCheck(unittest.TestCase):
    def test_turn(self):
        def question(text,facts=None,scene=None):
            return short_exchange([{'role':'system','content':''},{'role':'user','content':text}],facts,scene or {})
        self.assertEqual(question('ファム、今夜は一緒に乾杯しよう！')[0],'庆祝')
        self.assertIn('お茶',question('乾杯',scene={'noDrink':True})[1])
        self.assertIn('ハル',question('私の名前はハルです。')[1])
        self.assertIn('ハル',question('私の名前、覚えてる？',[{'label':'称呼','value':'ハル'}])[1])
        self.assertIsNone(question('今天工作中出了一件事。'))
    def test_bilingual(self):
        def output(q,answer,face):
            row={'choices':[{'delta':{'content':answer}}]}
            return list(japanese_reply([b'data: '+json.dumps(row).encode(),b'data: [DONE]'],q,face))
        good=output('你好','【微笑】おかえり！｜欢迎回来！',33)
        self.assertEqual(good[-2],{'text':'おかえり！','subtitle':'欢迎回来！'})
        rest=output('好累','【微笑】お酒、飲む？｜想喝酒吗？',39)
        self.assertEqual(rest[-3]['mood'],'心疼')
        self.assertNotIn('お酒',rest[-2]['text'])
        duplicate=output('好呀','【开心】一緒に飲もうか？✨   那么好，一起喝杯！｜那么好，一起喝杯！',38)
        self.assertEqual(duplicate[-2]['text'],'一緒に飲もうか？')
    def test_auditions(self):
        for number in QUICK.values():
            with wave.open(str(VOICE/'quick'/f'{number}.wav'),'rb') as clip:
                self.assertEqual(clip.getframerate(),32000)
                self.assertGreater(clip.getnframes(),16000)
        for item in AUDITIONS.values():
            with wave.open(str(VOICE.parent/'语音试听'/item),'rb') as audio:
                self.assertEqual((audio.getsampwidth(),audio.getnchannels(),audio.getframerate()),(2,1,32000))
                self.assertGreater(audio.getnframes(),64000)
