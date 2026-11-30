'use client';
import { useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { VistaMandanti } from './VistaMandanti';

export default function Layout({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id?: string }>();
  return <>{children}<VistaMandanti idSel={id} /></>;
}
