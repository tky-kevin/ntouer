import {useLayoutEffect,useRef,useState} from 'react';

// An empty value follows the theme; only an explicit choice persists a hex color.
export function CourseColor({value,onChange,name,label='課程顏色'}:{value:string;onChange:(color:string)=>void;name?:string;label?:string}){
 const ref=useRef<HTMLDivElement>(null),[accent,setAccent]=useState('#000000');
 useLayoutEffect(()=>{if(ref.current)setAccent(getComputedStyle(ref.current).getPropertyValue('--accent').trim());},[]);
 return <div ref={ref} className="field"><span>{label}</span>{name&&<input type="hidden" name={name} value={value}/>}<input aria-label={label} type="color" value={value||accent} onChange={e=>onChange(e.target.value)}/><label><input type="checkbox" checked={!value} onChange={e=>onChange(e.target.checked?'':accent)}/> 跟隨主題</label></div>;
}
