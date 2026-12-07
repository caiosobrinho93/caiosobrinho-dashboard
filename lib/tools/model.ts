export type Price = { market: string; amount: number; date: string };
export type Product = { id: string; name: string; category: string; photo: string; prices: Price[] };
export type Preset = { id: string; name: string; items: { productId: string; quantity: number }[] };
export type Subscription = { id: string; name: string; amount: number; cycle: "monthly" | "annual"; due: string; active: boolean };
export function latestPrices(prices: Price[]): Price[] {
 const map = new Map<string, Price>();
 for (const p of prices) { const key=p.market.trim().toLocaleLowerCase("pt-BR"); const old=map.get(key); if(!old || p.date >= old.date) map.set(key,p); }
 return [...map.values()].sort((a,b)=>a.amount-b.amount);
}
export function compareMarkets(products: Product[], items: Preset["items"]) {
 const selected=items.flatMap(item=>{const product=products.find(p=>p.id===item.productId);return product?[{...item,prices:latestPrices(product.prices)}]:[]});
 const names=new Map<string,string>();for(const row of selected)for(const p of row.prices)names.set(p.market.trim().toLocaleLowerCase("pt-BR"),p.market);
 return [...names].map(([key,name])=>{let total=0,matched=0;for(const row of selected){const p=row.prices.find(x=>x.market.trim().toLocaleLowerCase("pt-BR")===key);if(p){total+=p.amount*row.quantity;matched++}}return {name,total,matched,count:items.length}}).sort((a,b)=>Number(b.matched===b.count)-Number(a.matched===a.count)||b.matched-a.matched||a.total-b.total);
}
export function nextDue(iso:string,months:number) {const [y,m,d]=iso.split("-").map(Number);const date=new Date(y,m-1+months,1);const day=Math.min(d,new Date(date.getFullYear(),date.getMonth()+1,0).getDate());return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(day).padStart(2,"0")].join("-");}
export function calculateFinance(value:number, rate:number, months:number, discount:number, installment:number) {const r=rate/100;const simple=value*(1+r*months);const compound=value*Math.pow(1+r,months);const payment=r===0?value/months:value*r/(-Math.expm1(-months*Math.log1p(r)));const cash=value*(1-discount/100);return {simple,compound,payment,financedTotal:payment*months,cash,installmentTotal:installment*months};}
