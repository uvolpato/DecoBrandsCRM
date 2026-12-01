'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { oggi } from '@/lib/formati';
import { indirizzoCorretto } from '@/componenti/Pagina';

// Rotta corta come il prototipo: apre il trimestre di oggi (§7.8). Il trimestre lo decide il server, qui
// si sceglie solo l'indirizzo su cui leggere.
export default function Pagina() {
  const router = useRouter();
  useEffect(() => {
    const g = oggi();
    const dove = `/liquidazioni/${g.slice(0, 4)}/${Math.floor((Number(g.slice(5, 7)) - 1) / 3) + 1}`;
    indirizzoCorretto(dove); // stesso posto: «Torna a …» resta quello della pagina di prima (D-249)
    router.replace(dove);
  }, [router]);
  return null;
}
