"""Run from voice with the local speech interpreter. No user data or weights needed."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'voice'))
from streaming import join,HOP,OVERLAP
import numpy as np

n=HOP*OVERLAP
x=np.arange(3*n,dtype=np.float64)
y=(.4*np.sin(x*.042)+.22*np.sin(x*.00883)).astype('f4')
same=join(y[:n],y)
assert len(same)==len(y)
np.testing.assert_allclose(same,y,atol=1e-6)
for delta in (-100,-35,0,35,100):
    shifted=np.roll(y,delta)
    joined=join(y[:n],shifted)
    assert np.isfinite(joined).all()
    assert np.max(abs(joined))<.621
    assert len(joined)==len(y)
    np.testing.assert_array_equal(joined[n:],shifted[n:])
    assert np.max(abs(np.diff(joined[:n+1])))<.03
quiet=join(np.zeros(n,'f4'),np.zeros(n+28,'f4'))
assert len(quiet)==n+28 and np.count_nonzero(quiet)==0
print('OK - 7 audio joins at 32000 Hz')
