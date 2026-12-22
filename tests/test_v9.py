import json,unittest
from engine import PREPARED,short_exchange,japanese_reply
from speech import QUICK,AUDITIONS
from app import TRACKS,WEB
class InteractionTests(unittest.TestCase):
    def test_voice_labels(self):
        for m,j,z,face,pattern in PREPARED:
            self.assertTrue(j in QUICK or j in AUDITIONS)
            self.assertTrue(33<=face<=48)
        ask=lambda q:short_exchange([dict(role='user',content=q)],[],{})
        self.assertEqual(ask('撒个娇吧')[0],'撒娇')
        self.assertEqual(ask('ただいま！')[0],'温柔')
        self.assertIsNone(ask('ただいま！ 今日はどんな日だった？'))
        self.assertIsNone(ask('我累了，其实还想说件事'))
    def test_pipeline(self):
        def utterance(cue):
            chunks=[b'data: '+json.dumps({'choices':[{'delta':{'content':text}}]}).encode() for text in ('【微笑】そっか。','｜','是这样啊。')]
            return list(japanese_reply(chunks+[b'data: [DONE]'],'嗯嗯',cue))
        items=utterance(33)
        self.assertEqual([x['speech'] for x in items if 'speech' in x],['そっか。'])
        self.assertEqual(items[-2]['subtitle'],'是这样啊。')
        self.assertFalse(any('text' in x for x in utterance(39)[:-2]))
    def test_dlc(self):
        self.assertEqual(len(TRACKS),22)
        self.assertTrue(all(d>0 for _,d in json.loads((WEB/'tracks.json').read_text('utf8'))))
        for path in TRACKS.values():self.assertTrue(path.exists() and path.stat().st_size>10000)
    def test_caption(self):
        for caption in ('</think> を お断りする。','うん、そばにいるよ。','<think>'):
            line='【气声】うん、そばにいるよ。｜'+caption
            data=b'data: '+json.dumps({'choices':[{'delta':{'content':line}}]}).encode()
            result=list(japanese_reply([data,b'data: [DONE]'],'そばにいて',39))
            self.assertEqual(result[0]['mood'],'气声')
            self.assertEqual(result[-2].get('subtitle',''),'')
            self.assertEqual(result[-2]['text'],'うん、そばにいるよ。')
