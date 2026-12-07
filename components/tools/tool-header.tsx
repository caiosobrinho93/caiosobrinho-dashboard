import Link from "next/link";
export function ToolHeader({title,subtitle}:{title:string;subtitle:string}){return <div className="page-header"><div className="page-heading"><Link className="tool-back" href="/ferramentas">← Ferramentas</Link><h1 className="page-title">{title}</h1><p className="page-subtitle">{subtitle}</p></div></div>;}
export function ToolStatus({loading,error}:{loading:boolean;error:string}){return <>{loading?<p role="status" className="tool-status">Carregando dados…</p>:null}{error?<p role="alert" className="tool-error">{error}</p>:null}</>;}
