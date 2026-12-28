// ID3v2: eingebettetes Cover (APIC) finden. Kein DOM (nutzt nur Blob).

export const ssz=(u,o)=>(u[o]&0x7f)<<21|(u[o+1]&0x7f)<<14|(u[o+2]&0x7f)<<7|(u[o+3]&0x7f);
export function readApic(u){if(!(u[0]===0x49&&u[1]===0x44&&u[2]===0x33))return null;const ver=u[3],size=ssz(u,6);let p=10;if(u[5]&0x40)p+=ver===4?ssz(u,10):4+((u[10]<<24|u[11]<<16|u[12]<<8|u[13])>>>0);
  while(p+10<=Math.min(u.length,10+size)){const id=String.fromCharCode(u[p],u[p+1],u[p+2],u[p+3]);if(!/^[A-Z0-9]{4}$/.test(id))break;const fs=ver===4?ssz(u,p+4):((u[p+4]<<24|u[p+5]<<16|u[p+6]<<8|u[p+7])>>>0);
    if(fs<=0)break;
    if(id==='APIC'&&p+10+fs<=u.length){let q=p+10;const end=p+10+fs,enc=u[q++];let m='';while(q<end&&u[q])m+=String.fromCharCode(u[q++]);q+=2;
      if(enc===1||enc===2){while(q+1<end&&!(u[q]===0&&u[q+1]===0))q+=2;q+=2}else{while(q<end&&u[q])q++;q++}
      if(q<end)return new Blob([u.slice(q,end)],{type:/png/i.test(m)?'image/png':'image/jpeg'})}
    p+=10+fs}return null}
