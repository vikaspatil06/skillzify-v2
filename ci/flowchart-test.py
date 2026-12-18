# Flowchart coverage corpus: every construct must chart without
# an "unsupported" placeholder node.
import json, sys
sys.path.insert(0, "assets/js")
import flowchart_ast as fa
PROGS = {
 "match": "x=1\nmatch x:\n case 1: print(1)\n case _: print(0)",
 "try": "try:\n n=1/0\nexcept ZeroDivisionError:\n print(0)\nfinally:\n print(1)",
 "comp": "s=[i*i for i in range(9) if i%2]\nprint(s)",
 "walrus": "while (l:=input()):\n print(l)",
 "with": "with open('f') as f:\n d=f.read()",
 "asyncfor": "async def m():\n async for x in gen():\n  print(x)",
 "asyncwith": "async def m():\n async with lock:\n  print(1)",
 "recursion": "def f(n):\n return 1 if n<=1 else n*f(n-1)\nprint(f(5))",
 "class": "class D:\n def bark(self): print(1)\nd=D()\nd.bark()",
 "nested": "def o():\n def i(): return 1\n return i()\nprint(o())",
 "decorator": "def d(fn): return fn\n@d\ndef h(): print(1)\nh()",
 "loops": "for i in range(3):\n if i==1: continue\n print(i)\nelse:\n print('done')",
}
bad = 0
for name, code in PROGS.items():
    out = json.loads(fa.to_ir(code))
    labels = []
    def collect(o):
        if isinstance(o, dict):
            if "label" in o: labels.append(str(o["label"]))
            for v in o.values(): collect(v)
        elif isinstance(o, list):
            for v in o: collect(v)
    collect(out)
    if any("unsupported" in l.lower() for l in labels):
        print("FLOWCHART FAIL", name); bad += 1
if bad: sys.exit(1)
print("  ok flowchart-test: %d constructs chart cleanly" % len(PROGS))
