# Test audio for the Awsi tap flows: Al-Ikhlas laid out on the real Awsi ayah bounds, one 440 Hz tone per word with a 160 ms pause before the next.
# It is not recitation; it only gives the tap panel real audio with real pauses. Writes tones.mp3 and s112.json (md5, bytes) next to this file.
import numpy as np, wave, subprocess, hashlib, json, os
here=os.path.dirname(os.path.abspath(__file__)); sr=44100; x=np.zeros(int(sr*21.5))
verses=[[1,4683,7539],[2,7539,10332],[3,10332,13839],[4,13839,18123]]; words={1:4,2:2,3:4,4:5}
for a,s,e in verses:
    step=(e-s)/words[a]
    for i in range(words[a]):
        a0,a1=int((s+i*step)/1000*sr),int((s+(i+1)*step-160)/1000*sr); x[a0:a1]=0.5*np.sin(2*np.pi*440*np.arange(a1-a0)/sr)
w=wave.open(here+'/tones.wav','wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((x*32767).astype('<i2').tobytes()); w.close()
subprocess.run(['ffmpeg','-y','-loglevel','error','-i',here+'/tones.wav','-b:a','64k',here+'/tones.mp3'],check=True)
b=open(here+'/tones.mp3','rb').read(); json.dump({'md5':hashlib.md5(b).hexdigest(),'bytes':len(b),'durationMs':21500,'verses':verses},open(here+'/s112.json','w'))
