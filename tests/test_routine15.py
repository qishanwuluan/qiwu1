import unittest
from engine import reunion


class Routine(unittest.TestCase):
    def test_reunion_intervals(self):
        replies=[reunion([{'content':'我回来了'}],{'carry':key}) for key in ('back','next','long')]
        self.assertEqual(len(set(x[1] for x in replies)),3)
        self.assertIn('椅子',replies[0][2])
        self.assertIn('昨晚',replies[1][2])
        self.assertIn('好久不见',replies[2][2])

    def test_stamps(self):
        for key,word in [('rest','辛苦了'),('victory','小小胜利'),('ordinary','寻常好日')]:
            reply=reunion([{'content':'ただいま！'}],{'carry':key})
            self.assertIn('コースター',reply[1])
            self.assertIn(word,reply[2])

    def test_current_request_takes_precedence(self):
        for message in ['我回来了，今天发生了一件事','你还记得我是谁吗','我好累','晚安']:
            self.assertIsNone(reunion([{'content':message}],{'carry':'long'}))
        self.assertIsNone(reunion([{'content':'我回来了'}],{'carry':'rest','quiet':True}))
        self.assertIsNone(reunion([{'content':'我回来了'}],{}))
