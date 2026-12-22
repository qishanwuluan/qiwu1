import unittest
from engine import Engine, reunion, schedule_reply, short_exchange
from api_chat import _dialogue
from types import SimpleNamespace


class Continuity(unittest.TestCase):
    def test_return(self):
        history=[dict(content='我回来了')]
        self.assertIn('隣',reunion(history,{'carry':'care'})[1])
        self.assertIn('常連',reunion(history,{'carry':'familiar'})[1])
        self.assertIsNone(reunion(history,{'carry':'care','quiet':True}))
        self.assertIsNone(reunion([dict(content='我回来了，我今天很开心！')],{'carry':'care'}))

    def test_profile(self):
        q=[dict(content=''),dict(content='还记得我最喜欢喝什么吗？')]
        answer=short_exchange(q,[dict(label='最爱 · 饮品',value='桂花乌龙')],{})
        self.assertIn('ウーロン茶',answer[1])
        self.assertIn('桂花乌龙',answer[2])
        self.assertIn('猜',short_exchange(q,[],{})[2])

    def test_ja_unknown_has_translation(self):
        result=list(Engine().answer('4b',[dict(role='user',content='你还记得我叫什么名字吗？')],'e',memory=[],scene={'language':'ja'}))
        self.assertIn('呼べば',result[1]['text'])
        self.assertIn('称呼',result[1]['subtitle'])

    def test_precise_date(self):
        scene=dict(thread='面试 · 计划在2026-12-30 15:05，结果未知')
        reply=schedule_reply([dict(content='我的面试改到哪一天了？')],scene)
        self.assertIn('水曜日',reply[1])
        self.assertIn('15:05',reply[2])
        self.assertIn('星期三',reply[2])
        self.assertIsNone(schedule_reply([dict(content='面试的时候怎么办？')],scene))
        scene['rescheduled']=True
        self.assertIn('改到',schedule_reply([dict(content='面试改到下周三了')],scene)[2])
        self.assertIsNone(schedule_reply([dict(content='面试改到下周三了，我好焦虑')],scene))
        scene['thread']='面试 · 计划在2026-02-30，结果未知'
        self.assertIsNone(schedule_reply([dict(content='改期了。')],scene))

    def test_private_thread(self):
        body={'messages':[dict(role='user',content='我回来了')],'memory':[dict(label='称呼',value='月亮')],
              'scene':{'carry':'care','thread':'见编辑 · 计划在2027-01-01，结果未知','language':'ja','rescheduled':True}}
        private=_dialogue(body,SimpleNamespace(shareMemory=False))
        self.assertNotIn('见编辑',str(private))
        self.assertNotIn('月亮',str(private))
        self.assertNotIn('carry',private[1])
        allowed=_dialogue(body,SimpleNamespace(shareMemory=True))
        self.assertIn('见编辑',str(allowed[0]))
        self.assertIn('月亮',str(allowed[0]))
