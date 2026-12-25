// The browser script moves one number, --turn, from 0 to 1. Everything on the table
// derives its place, size and light from it here.
export const turntableStyles = `
@property --lift{syntax:"<number>";inherits:false;initial-value:1}
swap-turntable{--r:min(244px,20.5vw);--tilt:-24deg;--gold:#f0c869;position:relative;display:grid;grid-template-columns:minmax(0,5fr) minmax(0,8fr);grid-template-rows:1fr auto;column-gap:12px;min-height:600px;padding:52px 0 44px 52px;margin-bottom:28px;border-radius:28px;color:#f3f6ef;overflow:hidden;isolation:isolate;
background:radial-gradient(60% 70% at 70% 62%,#2b6a52 0,#17453a 42%,transparent 75%),#0c2620}
swap-turntable:after{content:"";position:absolute;inset:0;z-index:-1;opacity:0;transition:opacity .9s;background:radial-gradient(52% 62% at 69% 62%,#c08d3a 0,#5b4a24 45%,transparent 78%)}
swap-turntable[data-arrived]:after{opacity:.38}
swap-turntable[data-phase=accepted]:after{opacity:.85}
swap-turntable p{color:#b9cdc2;font-size:15px;margin:14px 0 0;max-width:26em}
.story{width:470px;max-width:100vw;display:grid;align-content:start;z-index:2;pointer-events:none}
.story .eyebrow{margin:0 0 14px;color:var(--gold);font-size:14px;font-weight:650}
.story>div{grid-area:2/1;transition:opacity .16s,translate .16s,visibility .16s;opacity:0;translate:0 14px;visibility:hidden}
.story h2{font-size:clamp(23px,2.5vw,31px);line-height:1.45;letter-spacing:-.02em;font-weight:750;margin:0;text-wrap:balance;word-break:auto-phrase}
[data-phase=open]:not([data-arrived]) [data-when~=open][data-side=give],
[data-phase=open][data-arrived] [data-when~=open][data-side=receive],
[data-phase=sending]:not([data-arrived]) [data-when~=sending][data-side=give],
[data-phase=sending][data-arrived] [data-when~=sending][data-side=receive],
[data-phase=waiting] [data-when=waiting],[data-phase=accepted] [data-when=accepted],[data-phase=declined] [data-when=declined]{opacity:1;translate:0 0;visibility:visible;transition:opacity .4s .17s,translate .55s cubic-bezier(.2,.8,.2,1) .17s,visibility 0s .17s}
swap-turntable-stage{display:block;grid-area:1/2/3/3;position:relative;perspective:1250px;cursor:grab;touch-action:pan-y;margin-block:-52px -44px;outline-offset:-8px;border-radius:28px;min-height:430px}
[data-moving] swap-turntable-stage:active{cursor:grabbing}
swap-turntable-stage:focus-visible{outline:2px solid var(--gold)}
.world,.world>*{position:absolute;left:50%;top:0}
.world{top:55%;transform-style:preserve-3d;transform:rotateX(var(--tilt));transition:transform var(--hold,1.4s) cubic-bezier(.3,0,.3,1)}
.world>*{--a:calc((var(--k,0) - var(--turn)) * var(--step));left:0}
.table,.rim{width:calc(var(--r)*2.52);height:calc(var(--r)*2.52);margin:calc(var(--r)*-1.26);border-radius:50%;transform:rotateX(90deg)}
.table{background:radial-gradient(circle at 50% 78%,#3d7d63 0,#1d5140 38%,#113529 72%,#0d2a22 100%);box-shadow:0 0 0 7px #0a211b,0 0 90px 30px #04120e99}
.grain{position:absolute;inset:5%;border-radius:50%;transform:rotate(calc(var(--turn)*var(--step)));background:repeating-conic-gradient(#ffffff0f 0 .5deg,transparent .5deg 10deg);-webkit-mask:radial-gradient(transparent 52%,#000 53% 61%,transparent 62%);mask:radial-gradient(transparent 52%,#000 53% 61%,transparent 62%)}
.rim{overflow:visible;transform:rotateX(90deg) translateZ(1px)}
.rim path{fill:none;stroke-linecap:round}
.track{stroke:#ffffff2e;stroke-width:.9;stroke-dasharray:.008 .035}
.link{stroke:var(--gold);stroke-width:2;stroke-dasharray:1 1.2;stroke-dashoffset:1.1;transition:stroke-dashoffset .5s;filter:drop-shadow(0 0 3px #ffcf66)}
swap-turntable:has(.approve[data-holding]) .mine{stroke-dashoffset:0;transition:stroke-dashoffset var(--hold) linear}
[data-sent=approve] .mine,[data-phase=waiting] .mine,[data-phase=accepted] .link{stroke-dashoffset:0}
[data-phase=accepted] .link{transition:stroke-dashoffset .42s linear;transition-delay:calc((var(--i) - 1)*.4s)}
[data-phase=waiting] .track{animation:breathe 2.4s ease-in-out infinite}
@keyframes breathe{50%{stroke:#f0c869cc}}
.seat{transform-origin:50% 100%;transform:translate(-50%,-100%) translate3d(calc(sin(var(--k)*var(--step))*var(--r)*.92),-4px,calc(cos(var(--k)*var(--step))*var(--r)*.92 + var(--r)*.4)) rotateX(24deg)}
.seat span{display:block;white-space:nowrap;font-size:13px;font-weight:650;padding:3px 13px;border-radius:20px;background:#0a211bd9;color:#cfe0d6}
.seat.you span{background:var(--gold);color:#2b2108}
.item{width:calc(var(--r)*.94);transform-origin:50% 100%;translate:-50% -100%;transform:translate3d(calc(sin(var(--a))*var(--r)*.92),0,calc(cos(var(--a))*var(--r)*.92)) rotateX(24deg) scale(var(--lift));transition:--lift .7s cubic-bezier(.2,1.5,.4,1);filter:brightness(calc(.74 + .26*cos(var(--a))))}
.item.wrapped{width:calc(var(--r)*.52)}
.photo-card{background:#fffdf7;padding:6px;border-radius:14px;box-shadow:0 1px 0 #fff inset,0 12px 26px #03110c66}
.photo-card img,.photo-card video,.blank{display:block;width:100%;aspect-ratio:3/2;object-fit:cover;border-radius:9px;background:#dfe7df;color:#1d342f}
.blank{display:grid;place-items:center;padding:12px;font-weight:700}
[data-arrived]:not([data-moving]) .item.arrives{--lift:1.16}
.shadow{width:calc(var(--r)*.95);height:calc(var(--r)*.34);translate:-50% -50%;border-radius:50%;background:radial-gradient(closest-side,#020b08b3,transparent);transform:translate3d(calc(sin(var(--a))*var(--r)*.92),-1px,calc(cos(var(--a))*var(--r)*.92)) rotateX(90deg)}
.parcel{display:block;width:100%;overflow:visible}
.cloth{fill:oklch(.68 .13 var(--hue))}.ear{fill:oklch(.76 .13 var(--hue))}.knot{fill:oklch(.55 .12 var(--hue))}
.fold{fill:none;stroke:oklch(.55 .12 var(--hue));stroke-width:2.2;stroke-linecap:round}
swap-turntable:has(.approve[data-holding]) .world{transform:translateZ(110px) rotateX(calc(var(--tilt) + 5deg))}
.answer{z-index:2;align-self:end;display:grid;gap:14px;justify-items:start;transition:opacity .4s,visibility .4s}
swap-turntable:not([data-phase=open],[data-phase=sending]) .answer{opacity:0;visibility:hidden}
.answer button{position:relative;overflow:hidden;touch-action:manipulation;user-select:none;-webkit-user-select:none}
.answer button:focus-visible,.answer a:focus-visible{outline:2px solid var(--gold);outline-offset:3px}
.approve{min-width:270px;min-height:60px;padding:0 30px;border-radius:32px;background:#f3f6ef;color:#12342a;font-weight:750;font-size:17px;transition:scale .25s,background .4s}
[data-arrived] .approve{background:var(--gold)}
.answer [data-holding]{scale:.97}
.fill{position:absolute;inset:0;transform-origin:0 50%;transform:scaleX(0);transition:transform .35s;background:#fff8}
.answer [data-holding] .fill{transform:scaleX(1);transition:transform var(--hold-delay) linear}
.answer .label{position:relative;display:block}
swap-turntable:not([data-arrived]) .approve [data-side=receive],[data-arrived] .approve [data-side=give]{display:none}
[data-phase=sending] .answer button{opacity:.65}
.more{display:flex;flex-wrap:wrap;gap:10px 22px;align-items:center;font-size:14px}
.more a{color:#dcebe1}
.decline{color:#b9cdc2;padding:9px 14px;margin-left:-14px;border-radius:20px}
.decline:hover{color:#fff}
.decline .fill{background:#ffffff3d}
.more a+swap-turntable-decline .decline{margin-left:0}
swap-turntable-message{display:block;min-height:1.65em;font-size:14px;color:var(--gold)}
[data-phase=declined] .world{transform:translateZ(-160px) rotateX(var(--tilt));opacity:.45;transition:transform 1s,opacity 1s}
.sparks{transform-style:preserve-3d}
.sparks i{--a:calc(var(--i)*10deg);position:absolute;width:7px;height:7px;margin:-3px;border-radius:50%;background:#ffe3a0;box-shadow:0 0 12px 3px #ffc64d;opacity:0;transform:translate3d(calc(sin(var(--a))*var(--r)*1.18),0,calc(cos(var(--a))*var(--r)*1.18))}
[data-sent=approve][data-phase=accepted] .sparks i{animation:rise 1.9s cubic-bezier(.15,.7,.3,1) calc(var(--links,1s) + mod(var(--i)*7,11)*45ms) both}
@keyframes rise{0%{opacity:0}12%{opacity:1}100%{opacity:0;transform:translate3d(calc(sin(var(--a))*var(--r)*1.4),calc((120px + mod(var(--i)*13,17)*13px)*-1),calc(cos(var(--a))*var(--r)*1.4)) scale(.2)}}
.past{max-width:none;margin:0}.past ul{margin:14px 0 0;padding-left:20px;color:#607069}
@media(max-width:860px){
swap-turntable{--r:min(210px,31vw);grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto auto;padding:30px 22px 26px;min-height:0;border-radius:22px;background:radial-gradient(90% 46% at 50% 58%,#2b6a52 0,#17453a 45%,transparent 78%),#0c2620}
swap-turntable:after{background:radial-gradient(80% 42% at 50% 58%,#c08d3a 0,#5b4a24 45%,transparent 78%)}
swap-turntable-stage{grid-area:2/1;margin:0 -22px;min-height:0;height:calc(var(--r)*2.05)}
.story{width:auto;max-width:none}
.world{top:57%}
.answer{grid-row:3;justify-items:stretch;text-align:center}
.more{justify-content:center}
.decline,.more a+swap-turntable-decline .decline{margin:0}
}
@media(prefers-reduced-motion:reduce){
swap-turntable *,swap-turntable:after{animation:none!important;transition-duration:.01s!important;transition-delay:0s!important}
.answer [data-holding] .fill,swap-turntable:has(.approve[data-holding]) .mine{transition-duration:var(--hold)!important}
}
`;
