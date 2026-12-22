class Recorder extends AudioWorkletProcessor{
 constructor(options){
  super();this.call=!!options?.processorOptions?.call;
  this.audio=new Float32Array(this.call?1024:2048);
  this.ref=new Float32Array(this.audio.length);this.fill=0
 }
 process(input){
  const samples=input[0][0];
  if(samples)for(let i=0;i<samples.length;i++){
   if(this.call)this.ref[this.fill]=input[1]?.[0]?.[i]||0;
   this.audio[this.fill++]=samples[i];
   if(this.fill===this.audio.length){
    this.port.postMessage(this.call?{mic:this.audio,reference:this.ref}:this.audio);
    this.fill=0
   }
  }
  return true
 }
}
registerProcessor('night-recorder',Recorder);
