import json,unittest
from engine import japanese_reply,MARKS,MOODS

def receive(parts,question='雨は好き？',cue=33):
    def wire():
        for s in parts:
            yield b'data: '+json.dumps({'choices':[{'delta':{'content':s}}]}).encode()
        yield b'data: [DONE]'
    return list(japanese_reply(wire(),question,cue))

class Tests(unittest.TestCase):
    def test_marker_does_not_reach_audio(self):
        self.assertEqual(list(MARKS.values()),list(MOODS))
        for chunks in [['笑','うん、','雨は好きだよ。','｜喜欢雨。'],['笑うん、雨は好きだよ。｜喜欢雨。']]:
            frames=receive(chunks)
            self.assertEqual(frames[0],{'mood':'轻笑'})
            self.assertEqual([x['speech'] for x in frames if 'speech' in x],['うん、雨は好きだよ。'])
            self.assertEqual(frames[-2]['subtitle'],'喜欢雨。')
    def test_careful_tone(self):
        frames=receive(['笑ふふっ、そばにいるよ。','｜我在你身边。'],'好累',39)
        self.assertEqual(frames[0],{'mood':'心疼'})
        self.assertEqual([x['speech'] for x in frames if 'speech' in x],['そばにいるよ。'])
        self.assertFalse(any(x.get('early') for x in frames))
