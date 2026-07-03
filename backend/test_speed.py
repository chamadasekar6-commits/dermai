import time
import numpy as np

start = time.time()
import onnxruntime as ort
print(f'onnxruntime import: {time.time()-start:.2f}s')

start = time.time()
sess = ort.InferenceSession('models/dermai_mobilenetv2.onnx', providers=['CPUExecutionProvider'])
print(f'model load: {time.time()-start:.2f}s')

dummy = np.zeros((1,3,224,224), dtype=np.float32)
start = time.time()
out = sess.run(None, {'input': dummy})
print(f'first inference: {time.time()-start:.3f}s')

start = time.time()
out = sess.run(None, {'input': dummy})
print(f'second inference: {time.time()-start:.3f}s')

classes = ['normal','kering','berminyak','berjerawat']
print(f'scores: {dict(zip(classes, out[0].round(3)))}')
