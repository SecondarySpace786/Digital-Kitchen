export const OWNER_KEY = "tableos_motion_owner";
export const bootKey = (owner: string) => `tableos_motion_boot:${owner}`;
export const prefsKey = (owner: string) => `tableos_motion:${owner}`;

/** Runs before first paint so saved motion and theme choices never flash. */
export const BOOT_SCRIPT = `try{
var d=document.documentElement,s=localStorage,m=function(q){return matchMedia(q).matches};
var o=s.getItem("${OWNER_KEY}")||"guest",c=JSON.parse(s.getItem("tableos_motion_boot:"+o))||{};
if(c.none||((c.reduce||"system")==="system"&&m("(prefers-reduced-motion: reduce)")))d.dataset.motion="none";
if(c.off)d.dataset.motionOff=c.off;
d.style.setProperty("--motion-scale",c.scale||1);
d.style.setProperty("--loader-ms",(c.loaderMs||2000)+"ms");
var t=s.getItem("tableos_theme");
if(t==="dark"||(t==="system"&&m("(prefers-color-scheme: dark)")))d.classList.add("dark");
d.dataset.theme=s.getItem("tableos_color_theme")||"default";
}catch(e){}`;
