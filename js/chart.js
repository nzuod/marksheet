// ---- キャンバス手描きの折れ線グラフ（成績推移とグループ詳細で共用） ----
import { shortDate } from "./util.js";

// 縦軸の範囲。値の最小〜最大に余白を付け、目盛り4区間がきりのよい数になる範囲（0〜100内・幅20以上）にする
export function rateAxis(values){
  if(!values.length) return { min:0, max:100 };
  var lo = Math.min.apply(null, values), hi = Math.max.apply(null, values);
  var margin = Math.max(2, (hi-lo)*0.1);
  lo = Math.max(0, lo-margin); hi = Math.min(100, hi+margin);
  var steps = [5,10,15,20,25];
  for(var i=0;i<steps.length;i++){
    var step = steps[i];
    var min = Math.floor(lo/step)*step;
    // 上側だけが大きく空くときは下端を下げて、データを中央に寄せる
    while(min>=step && (min+step*4-hi)-(lo-min)>step) min -= step;
    if(min+step*4>100) min = 100-step*4;
    if(min<=lo && min+step*4>=hi) return { min:min, max:min+step*4 };
  }
  return { min:0, max:100 };
}

// canvas を画面の解像度に合わせて消去し、描画用の道具一式を返す。count は横方向の点の数
export function createChart(canvas, count){
  var ctx = canvas.getContext('2d');
  var rect = canvas.getBoundingClientRect();
  var dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(rect.width*dpr));
  canvas.height = Math.max(1, Math.round(rect.height*dpr));
  ctx.setTransform(dpr,0,0,dpr,0,0);
  var W = rect.width, H = rect.height;
  ctx.clearRect(0,0,W,H);
  var cs = getComputedStyle(document.documentElement);
  function cssVar(name, fallback){ return (cs.getPropertyValue(name)||fallback).trim(); }
  var lineColor = cssVar('--accent', '#35406B');
  var gridColor = cssVar('--line', '#ddd');
  var textColor = cssVar('--ink-soft', '#666');
  var pad = {l:34, r:12, t:14, b:22};
  var plotW = W-pad.l-pad.r, plotH = H-pad.t-pad.b;
  var vmin = 0, vmax = 100;
  var reveal = 1; // 線を左から描くアニメーション用（0〜1）

  function xAt(i){ return pad.l + (count<=1 ? plotW/2 : plotW*i/(count-1)); }
  function yAt(v){ return pad.t+plotH-((v-vmin)/(vmax-vmin))*plotH; }

  function message(text){
    ctx.fillStyle = textColor; ctx.font = '13px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, W/2, H/2);
  }
  function setRange(min, max){ vmin = min; vmax = max; }
  function drawAxes(yFmt){
    ctx.strokeStyle = gridColor; ctx.lineWidth = 1;
    ctx.beginPath();
    for(var g=0; g<=4; g++){ var y = pad.t + plotH*g/4; ctx.moveTo(pad.l,y); ctx.lineTo(W-pad.r,y); }
    ctx.stroke();
    ctx.fillStyle = textColor; ctx.font = '10px sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for(var g2=0; g2<=4; g2++){
      var val = vmax-(vmax-vmin)*g2/4, y2 = pad.t + plotH*g2/4;
      ctx.fillText(yFmt(val), pad.l-6, y2);
    }
  }
  function setReveal(p){ reveal = Math.max(0, Math.min(1, p)); }
  function drawLine(values, color){
    color = color || lineColor;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, pad.l + plotW*reveal + 4, H); ctx.clip();
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
    var started = false;
    values.forEach(function(v,i){
      if(v==null){ started=false; return; }
      var x=xAt(i), y=yAt(v);
      if(!started){ ctx.moveTo(x,y); started=true; } else { ctx.lineTo(x,y); }
    });
    ctx.stroke();
    ctx.fillStyle = color;
    values.forEach(function(v,i){
      if(v==null) return;
      ctx.beginPath(); ctx.arc(xAt(i),yAt(v),2.5,0,Math.PI*2); ctx.fill();
    });
    ctx.restore();
  }
  // 選択中の点を丸で囲む
  function drawMarker(i, v){
    ctx.strokeStyle = lineColor; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(xAt(i),yAt(v),6,0,Math.PI*2); ctx.stroke();
  }
  // 目標ライン（破線＋名前と%）。名前は右端・左端・中央のうち、他の名前と重ならない位置に置く
  function drawGoals(lines){
    var color = cssVar('--warn', '#9C6B1F');
    var bg = cssVar('--paper', '#fff');
    var placed = [];
    ctx.save();
    ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    lines.slice().sort(function(a,b){ return b.rate-a.rate; }).forEach(function(l){
      var y = yAt(l.rate);
      ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.setLineDash([5,4]);
      ctx.beginPath(); ctx.moveTo(pad.l,y); ctx.lineTo(W-pad.r,y); ctx.stroke();
      var name = l.name.length>12 ? l.name.slice(0,12)+'…' : l.name;
      var text = name+' '+l.rate+'%', w = ctx.measureText(text).width;
      var xs = [W-pad.r-w, pad.l+4, pad.l+(plotW-w)/2];
      var x = xs.filter(function(cx){
        return !placed.some(function(p){ return Math.abs(p.y-y)<12 && cx<p.x+p.w+4 && p.x<cx+w+4; });
      })[0];
      if(x===undefined) x = xs[0];
      placed.push({ x:x, y:y, w:w });
      ctx.globalAlpha = 0.85; ctx.fillStyle = bg; ctx.fillRect(x-2, y-13, w+4, 11);
      ctx.globalAlpha = 1; ctx.fillStyle = color; ctx.fillText(text, x, y-2);
    });
    ctx.restore();
  }
  // 横軸の日付（最初と最後だけ）
  function drawDates(times){
    ctx.fillStyle = textColor; ctx.font = '10px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText(shortDate(times[0]), pad.l, H-pad.b+6);
    if(times.length>1){
      ctx.textAlign = 'right';
      ctx.fillText(shortDate(times[times.length-1]), W-pad.r, H-pad.b+6);
    }
  }

  return { xAt:xAt, message:message, setRange:setRange, setReveal:setReveal, drawAxes:drawAxes, drawLine:drawLine,
    drawMarker:drawMarker, drawGoals:drawGoals, drawDates:drawDates };
}
