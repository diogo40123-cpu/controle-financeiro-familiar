import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'

/** "2026-11-28" -> "28/11/2026" */
export const formatDate = (iso: string) => format(parseISO(iso), 'dd/MM/yyyy')
/** timestamp -> "28/11/2026 14:05" */
export const formatDateTime = (iso: string) => format(parseISO(iso), 'dd/MM/yyyy HH:mm')
/** "novembro/2026" */
export const formatMonth = (d: Date) => format(d, "MMMM'/'yyyy", { locale: ptBR })
/** data local de hoje em ISO (sem fuso) */
export const todayISO = () => format(new Date(), 'yyyy-MM-dd')
