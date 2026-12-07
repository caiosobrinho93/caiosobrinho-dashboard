"use client";
import { useEffect,useRef,useState,type RefObject } from "react";
import { pullDistance,shouldRefresh } from "@/lib/pull-refresh";
export function usePullRefresh(ref:RefObject<HTMLElement|null>,enabled:boolean,refreshing:boolean,onRefresh:()=>Promise<void>,route:string) {
 const [distance,setDistance]=useState(0);
 const callback=useRef(onRefresh);
 useEffect(()=>{callback.current=onRefresh},[onRefresh]);
 useEffect(()=>{
  const el=ref.current;
  setDistance(0);
  if(!el||!enabled||refreshing)return;
  let start:{x:number;y:number;id:number}|null=null;
  let pull=0, locked=false;
  const reset=()=>{start=null;pull=0;locked=false;setDistance(0)};
  const top=()=>Math.max(window.scrollY,document.scrollingElement?.scrollTop??0,el.scrollTop)<=1;
  function begin(e:TouchEvent){
   reset();
   if(e.touches.length!==1||!top()||!(e.target instanceof Element))return;
   if(e.target.closest("input,textarea,select,button,[contenteditable],.overlay,.modal,.mobile-dock"))return;
   for(let p:Element|null=e.target;p&&p!==el;p=p.parentElement){const style=getComputedStyle(p);if(/auto|scroll/.test(style.overflowY)&&p.scrollHeight>p.clientHeight+2)return;if(/auto|scroll/.test(style.overflowX)&&p.scrollWidth>p.clientWidth+2)return;}
   const t=e.touches[0];start={x:t.clientX,y:t.clientY,id:t.identifier};
  }
  function move(e:TouchEvent){
   if(!start)return;
   if(e.touches.length!==1||!top()){reset();return;}
   const t=e.touches[0];if(t.identifier!==start.id){reset();return;}
   const dx=t.clientX-start.x,dy=t.clientY-start.y;
   if(!locked){if(Math.abs(dx)<9&&Math.abs(dy)<9)return;if(dy<0||Math.abs(dx)>dy*.7){reset();return;}locked=true;}
   if(e.cancelable)e.preventDefault();
   pull=pullDistance(dx,dy);setDistance(pull);
  }
  function end(){const run=locked&&shouldRefresh(pull);reset();if(run)void callback.current();}
  el.addEventListener("touchstart",begin,{passive:true});
  el.addEventListener("touchmove",move,{passive:false});
  el.addEventListener("touchend",end,{passive:true});
  el.addEventListener("touchcancel",reset,{passive:true});
  return()=>{el.removeEventListener("touchstart",begin);el.removeEventListener("touchmove",move);el.removeEventListener("touchend",end);el.removeEventListener("touchcancel",reset)};
 },[ref,enabled,refreshing,route]);
 return distance;
}
