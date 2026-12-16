export const cameraScript = `
const el=id=>document.getElementById(id);
const video=document.querySelector("video");
const message=text=>el("message").textContent=text;
let stream,clip,timer;
function release(){
 clearInterval(timer);
 stream?.getTracks().forEach(track=>track.stop());
 video.srcObject=null;
 if(video.src)URL.revokeObjectURL(video.src);
 video.removeAttribute("src");
}
window.addEventListener("pagehide",release);
function preview(blob){
 release();
 clip=blob;
 el("heading").textContent="この動画で送りますか？";
 el("hint").hidden=true;
 el("record").hidden=el("native").hidden=true;
 el("retry").hidden=false;
 video.hidden=video.autoplay=video.muted=false;
 video.controls=true;
 video.src=URL.createObjectURL(blob);
 el("send").hidden=!blob.size||blob.size>80000000;
 message(el("send").hidden?"動画が長すぎます。短く撮り直してください。":"");
}
function nativeCamera(){
 release();
 video.hidden=el("record").hidden=true;
 el("native").hidden=false;
 message("");
}
async function openCamera(){
 try{
 const mime=["video/mp4","video/webm"].find(type=>MediaRecorder.isTypeSupported(type));
 if(!mime)return nativeCamera();
 stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:true});
 video.srcObject=stream;
 video.hidden=el("record").hidden=false;
 message("");
 const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:5000000});
 const chunks=[];
 recorder.ondataavailable=e=>chunks.push(e.data);
 recorder.onstop=()=>preview(new Blob(chunks,{type:mime}));
 el("record").onclick=()=>{
 if(recorder.state==="recording")return recorder.stop();
 try{recorder.start();}catch{return nativeCamera();}
 el("record").textContent="停止";
 let seconds=0;
 message("0 / 30 秒");
 timer=setInterval(()=>{
 message((++seconds)+" / 30 秒");
 if(seconds>=30 && recorder.state==="recording")recorder.stop();
 },1000);
 };
 }catch{nativeCamera();}
}
el("native").onclick=()=>el("file").click();
el("file").onchange=e=>{if(e.target.files[0])preview(e.target.files[0]);};
el("retry").onclick=()=>location.reload();
function back(){
 if(history.length===1||window.opener)window.close();
 else if(document.referrer)history.back();
}
el("back").onclick=back;
el("send").onclick=async()=>{
 video.pause();
 el("send").disabled=el("retry").disabled=true;
 message("送信中…");
 try{
 const response=await fetch(location.pathname,{method:"POST",body:clip});
 if(!response.ok){
 const body=await response.json().catch(()=>null);
 message(body?.error??(response.status===410?"このリンクは使えません。チャットでもう一度リンクをもらってください。":"送れませんでした。もう一度お試しください。"));
 return;
 }
 release();
 el("camera").hidden=true;
 el("done").hidden=false;
 setTimeout(back,1800);
 }catch{message("送れませんでした。もう一度お試しください。");}
 finally{el("send").disabled=el("retry").disabled=false;}
};
openCamera();
`;
