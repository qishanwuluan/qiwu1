"""Keep the two latency-sensitive threads on performance cores on hybrid Windows CPUs."""
import os
def tune(lane):
    if os.name!='nt' or os.getenv('NIGHTTALK_SCHEDULER')=='system':return
    try:
        import ctypes as c,struct
        k=c.windll.kernel32
        n=c.c_ulong()
        k.GetSystemCpuSetInformation(None,0,c.byref(n),None,0)
        if not 0<n.value<1000000:return
        data=c.create_string_buffer(n.value)
        if not k.GetSystemCpuSetInformation(data,n,c.byref(n),None,0):return
        choices={};i=0
        while i<n.value:
            size,kind,uid,group,idx,core,_,_,level,flags=struct.unpack_from('<IIIHBBBBBB',data.raw,i)
            if size<20:return
            if kind==group==0 and not flags&2:choices.setdefault(core,(level,idx))
            i+=size
        grades={x[0] for x in choices.values()}
        if len(grades)<2:return
        best=[idx for level,idx in choices.values() if level==max(grades)]
        if len(best)<2:return
        k.GetCurrentThread.restype=c.c_void_p
        th=c.c_void_p(k.GetCurrentThread())
        k.SetThreadIdealProcessor(th,best[-1-lane])
        k.SetThreadAffinityMask(th,c.c_size_t(1<<best[-1-lane]))
    except (OSError,AttributeError,IndexError,ValueError,struct.error):pass
