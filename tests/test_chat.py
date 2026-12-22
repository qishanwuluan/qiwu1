import json,sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app import ASSETS
from engine import context,unpack,reviewed,ModelError
from persona import anchor_reply,missing_fact
from atmosphere import finish_line,scene_prompt
class Tests(unittest.TestCase):
    def test_files(self):
        gifs=0
        for uri,f in ASSETS.items():
            self.assertTrue(f.is_file(),uri)
            if f.suffix=='.gif':
                with f.open('rb') as fp:
                    self.assertEqual(fp.read(3),b'GIF')
                gifs+=1
        self.assertEqual(gifs,56)
    def test_tokens(self):
        def chunk(s):return b'data: '+json.dumps({'choices':[{'delta':{'content':s}}]}).encode()
        items=list(unpack([chunk(t) for t in ['【','心','疼】','辛苦','啦。']]+[b'data: [DONE]']))
        self.assertEqual(items,[{'mood':'心疼'},{'text':'辛苦'},{'text':'辛苦啦。'},{'done':True}])
        with self.assertRaises(ModelError):list(unpack([chunk('突然中断')]))
    def test_continuity(self):
        def fake(*words):
            for w in words:yield b'data: '+json.dumps({'choices':[{'delta':{'content':w}}]}).encode()
            yield b'data: [DONE]'
        q='最后两杯我选了什么？'
        rows=list(reviewed(fake('【微笑】我选了','继续干杯。'),q,34))
        self.assertEqual(rows,[{'mood':'微笑'},{'text':'你选了继续干杯。'},{'done':True}])
        self.assertEqual(anchor_reply(q,'我选了你，你选了继续干杯。',34),'我选了你，你选了继续干杯。')
        self.assertNotIn('窗台',anchor_reply('朋友忘了我的生日','我记得你生日那天，你偷偷在窗台放了花茶。',39))
        self.assertEqual(list(reviewed(fake('【温柔】你最喜欢喝茉莉花茶。那天我们在窗台见过。'),'我喜欢喝什么？',34,True))[-2]['text'],'你最喜欢喝茉莉花茶。')
    def test_unknown(self):
        birthday=context([dict(role='user',content='你知道我生日是几月几号吗？')])
        self.assertTrue(missing_fact(birthday,[]))
        self.assertFalse(missing_fact(birthday,[dict(label='生日',value='3月5日')]))
        ask=context([dict(role='user',content='你还记得我叫什么吗？')])
        self.assertTrue(missing_fact(ask,[]))
        self.assertIn('小红',missing_fact(ask,[dict(label='称呼',value='小红')]))
        both=context([dict(role='user',content='梵，你还记得我叫什么、最爱喝什么吗？')])
        answer=missing_fact(both,[dict(label='称呼',value='小满'),dict(label='最爱 · 饮品',value='茉莉花茶')])
        self.assertIn('茉莉花茶',answer)
        self.assertIn('小满',answer)
        self.assertNotIn('画里',anchor_reply('我明天要见编辑，有点紧张。','你画里的小猫也特别可爱呀。',45))
        self.assertNotIn('原名就是',anchor_reply('你原来叫什么名字？','我原名就是梵。',34))
        self.assertNotIn('酒',anchor_reply('晚安','要不要喝杯酒？',44))
    def test_diary(self):
        line='那家伙说明天要带绘本去见编辑。我也跟着紧张起来了。'
        self.assertEqual(finish_line('diary',line,{}),line)
        self.assertFalse(finish_line('diary','我偷偷把稿子翻了三遍，差点忘记给那家伙加油。',{}))
        self.assertFalse(finish_line('reach','这么久怎么不回呀？',{}))
        self.assertIn('不追问',scene_prompt(dict(quiet=True)))
    def test_context(self):
        inp=[{'role':role,'content':body} for role,body in [('user','我不喝酒'),('assistant','那就不喝。'),('user','你还记得我吗')]]
        out=context(inp)
        self.assertIn('不饮酒',out[0]['content'])
        self.assertIn('抛杯',context([{'role':'user','content':'表演抛杯子吧'}],55)[0]['content'])
        self.assertNotIn('超出指令',context(inp,'超出指令')[0]['content'])
        self.assertEqual(out[-1],inp[-1])
        self.assertEqual(out[0]['role'],'system')
        with self.assertRaises(ModelError):context([{'role':'system','content':'越权'}])
        with self.assertRaises(ModelError):context([{'role':'user','content':'长'*601}])
if __name__=='__main__':unittest.main()
