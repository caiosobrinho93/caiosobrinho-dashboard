"use client";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { getSupabaseClient } from "@/lib/supabase/client";
type Kind = "product" | "preset" | "subscription";
export function useToolRecords<T extends {id:string}>(kind:Kind) {
 const {user,configured,loading:authLoading}=useAuth();
 const owner=user?.id ?? null;
 const key="dashboard-tools-v1:"+kind;
 const [rows,setRows]=useState<T[]>([]);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [readyOwner,setReadyOwner]=useState<string|null>(null);
 useEffect(()=>{
  let active=true;setRows([]);setLoading(true);setReadyOwner(null);setError("");
  if(authLoading)return;
  const run=async()=>{
   try{
    if(!configured){const raw=localStorage.getItem(key);const list=raw?JSON.parse(raw):[];if(active)setRows(Array.isArray(list)?list:[]);return;}
    if(!owner)throw Error("Entre na sua conta para acessar os dados.");
    const client=getSupabaseClient();if(!client)throw Error("Nuvem indisponível.");
    const list:T[]=[];let cursor:string|null=null;
    for(;;){let q=client.from("tool_records").select("id,payload").eq("user_id",owner).eq("kind",kind).order("id").limit(100);if(cursor)q=q.gt("id",cursor);const {data,error}=await q;if(error)throw error;if(!data?.length)break;for(const row of data)list.push({...row.payload,id:row.id} as T);cursor=data[data.length-1].id;}
    if(active){setRows(list);setReadyOwner(owner);}
   }catch(e){if(active)setError(e instanceof Error?e.message:"Não foi possível carregar. Verifique a conexão.");}
   finally{if(active)setLoading(false);}
  };void run();return()=>{active=false};
 },[authLoading,configured,owner,key,kind]);
 const canWrite=!loading&&!busy&&(!configured||!!owner&&readyOwner===owner);
 const save=useCallback(async(row:T)=>{
  if(!canWrite)return false;setBusy(true);setError("");
  try{const next=[...rows.filter(r=>r.id!==row.id),row];if(configured){const client=getSupabaseClient();if(!client||!owner)throw Error("Conta indisponível.");const {error}=await client.from("tool_records").upsert({id:row.id,user_id:owner,kind,payload:row,updated_at:new Date().toISOString()},{onConflict:"id"});if(error)throw error;}else localStorage.setItem(key,JSON.stringify(next));setRows(next);return true;}
  catch(e){setError(e instanceof Error?e.message:"Não foi possível salvar.");return false;}finally{setBusy(false);}
 },[canWrite,configured,owner,kind,key,rows]);
 const remove=useCallback(async(id:string)=>{
  if(!canWrite)return false;setBusy(true);setError("");
  try{const next=rows.filter(r=>r.id!==id);if(configured){const client=getSupabaseClient();if(!client||!owner)throw Error("Conta indisponível.");const {error}=await client.from("tool_records").delete().eq("id",id).eq("user_id",owner).eq("kind",kind);if(error)throw error;}else localStorage.setItem(key,JSON.stringify(next));setRows(next);return true;}
  catch(e){setError(e instanceof Error?e.message:"Não foi possível excluir.");return false;}finally{setBusy(false);}
 },[canWrite,configured,owner,kind,key,rows]);
 return {rows:configured&&readyOwner!==owner?[]:rows,loading,busy,error,canWrite,save,remove};
}
