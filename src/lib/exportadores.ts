/**
 * Converte o Relatorio (lib/relatorioExport.ts) em arquivos:
 *  - Excel (.xlsx): uma aba de resumo + uma aba por seção, com números de verdade
 *    (R$, %, datas) para somar e filtrar no Excel.
 *  - Word (.docx): documento formatado em paisagem, com títulos e tabelas.
 *  - PDF: A4 paisagem, tabelas com cabeçalho repetido e numeração de páginas.
 * As bibliotecas são carregadas só na hora de exportar (o app continua leve).
 */
import type { CellObject, Sheet } from 'write-excel-file/browser'
import { formatarValor, type Coluna, type Relatorio, type Secao } from './relatorioExport'

const VERDE = '0F766E'
const nomeAba = (s: string) => s.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31)
const parseData = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))

// ---------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------
export async function gerarExcel(rel: Relatorio): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const numerica = (c: Coluna) => c.tipo === 'moeda' || c.tipo === 'percent' || c.tipo === 'numero'
  const cab = (t: string, c?: Coluna): CellObject => ({ value: t, type: String, fontWeight: 'bold', textColor: '#FFFFFF', backgroundColor: `#${VERDE}`, wrap: true, align: c && numerica(c) ? 'right' : 'left' })
  const celula = (v: unknown, c: Coluna, negrito = false): CellObject | null => {
    if (v == null || v === '') return null
    const base: CellObject = negrito ? { fontWeight: 'bold', backgroundColor: '#E2E8F0' } : {}
    if (c.tipo === 'moeda' && typeof v === 'number') return { ...base, value: v, type: Number, format: '"R$" #,##0.00;[Red]-"R$" #,##0.00' }
    if (c.tipo === 'percent' && typeof v === 'number') return { ...base, value: v, type: Number, format: '0.0%' }
    if (c.tipo === 'numero' && typeof v === 'number') return { ...base, value: v, type: Number }
    if (c.tipo === 'data' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return { ...base, value: parseData(v), type: Date, format: 'dd/mm/yyyy' }
    return { ...base, value: String(v), type: String }
  }
  const resumo: Sheet<Blob> = {
    sheet: 'Resumo',
    columns: [{ width: 34 }, { width: 22 }],
    data: [
      [{ value: rel.titulo, type: String, fontWeight: 'bold', fontSize: 14, textColor: `#${VERDE}` }],
      [{ value: rel.subtitulo, type: String }],
      [{ value: `Gerado em ${rel.geradoEm}`, type: String, textColor: '#64748B' }],
      [],
      [cab('Indicador'), cab('Valor')],
      ...rel.resumo.map((x) => [{ value: x.rotulo, type: String }, { value: x.valor, type: String, align: 'right' as const }]),
      [],
      [{ value: 'Abas deste arquivo:', type: String, fontWeight: 'bold' }],
      ...rel.secoes.map((s) => [{ value: s.titulo, type: String }]),
      [],
      [{ value: rel.aviso, type: String, wrap: true, textColor: '#64748B' }],
    ],
  }
  const abas: Sheet<Blob>[] = rel.secoes.map((s: Secao) => ({
    sheet: nomeAba(s.titulo),
    stickyRowsCount: 1,
    columns: s.colunas.map((c) => ({ width: c.largura ?? (c.tipo === 'moeda' ? 16 : 14) })),
    data: [
      s.colunas.map((c) => cab(c.titulo, c)),
      ...s.linhas.map((l) => l.map((v, i) => celula(v, s.colunas[i]))),
      ...(s.totais ? [s.totais.map((v, i) => celula(v, s.colunas[i], true))] : []),
    ],
  }))
  return writeXlsxFile([resumo, ...abas]).toBlob()
}

// ---------------------------------------------------------------------
// Word
// ---------------------------------------------------------------------
export async function gerarWord(rel: Relatorio): Promise<Blob> {
  const d = await import('docx')
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, HeadingLevel, AlignmentType, PageOrientation, ShadingType, Footer, PageNumber } = d
  const direita = (c: Coluna) => (c.tipo === 'moeda' || c.tipo === 'percent' || c.tipo === 'numero' ? AlignmentType.RIGHT : AlignmentType.LEFT)
  const celula = (texto: string, opts: { cab?: boolean; negrito?: boolean; align?: (typeof AlignmentType)[keyof typeof AlignmentType] } = {}) =>
    new TableCell({
      shading: opts.cab ? { type: ShadingType.CLEAR, color: 'auto', fill: VERDE } : undefined,
      margins: { top: 40, bottom: 40, left: 80, right: 80 },
      children: [new Paragraph({ alignment: opts.align, children: [new TextRun({ text: texto, bold: opts.cab || opts.negrito, color: opts.cab ? 'FFFFFF' : undefined, size: 17, font: 'Calibri' })] })],
    })
  const tabela = (s: Secao) => new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ tableHeader: true, children: s.colunas.map((c) => celula(c.titulo, { cab: true, align: direita(c) })) }),
      ...s.linhas.map((l) => new TableRow({ children: l.map((v, i) => celula(formatarValor(v, s.colunas[i].tipo), { align: direita(s.colunas[i]) })) })),
      ...(s.totais ? [new TableRow({ children: s.totais.map((v, i) => celula(formatarValor(v, s.colunas[i].tipo), { negrito: true, align: direita(s.colunas[i]) })) })] : []),
    ],
  })
  const filhos: (InstanceType<typeof Paragraph> | InstanceType<typeof Table>)[] = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: rel.titulo, color: VERDE })] }),
    new Paragraph({ children: [new TextRun({ text: rel.subtitulo, italics: true })] }),
    new Paragraph({ spacing: { after: 200 }, children: [new TextRun({ text: `Gerado em ${rel.geradoEm}`, size: 18, color: '64748B' })] }),
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun('Resumo do período')] }),
    new Table({
      width: { size: 50, type: WidthType.PERCENTAGE },
      rows: rel.resumo.map((x) => new TableRow({ children: [celula(x.rotulo, { negrito: true }), celula(x.valor, { align: AlignmentType.RIGHT })] })),
    }),
  ]
  for (const s of rel.secoes) {
    filhos.push(new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 300 }, children: [new TextRun(s.titulo)] }))
    if (s.descricao) filhos.push(new Paragraph({ spacing: { after: 100 }, children: [new TextRun({ text: s.descricao, size: 18, color: '64748B' })] }))
    filhos.push(s.linhas.length ? tabela(s) : new Paragraph({ children: [new TextRun({ text: 'Sem dados neste período.', italics: true })] }))
  }
  filhos.push(new Paragraph({ spacing: { before: 400 }, children: [new TextRun({ text: rel.aviso, size: 16, color: '64748B', italics: true })] }))
  const doc = new Document({
    creator: 'Finanças da Família', title: rel.titulo, description: rel.subtitulo,
    styles: { default: { document: { run: { font: 'Calibri', size: 20 } } } },
    sections: [{
      properties: { page: { size: { orientation: PageOrientation.LANDSCAPE }, margin: { top: 720, bottom: 720, left: 720, right: 720 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ children: ['Página ', PageNumber.CURRENT, ' de ', PageNumber.TOTAL_PAGES], size: 16, color: '64748B' })] })] }) },
      children: filhos,
    }],
  })
  return Packer.toBlob(doc)
}

// ---------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------
export async function gerarPdf(rel: Relatorio): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const { autoTable } = await import('jspdf-autotable')
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  // fontes padrão do PDF não têm alguns símbolos: troca por equivalentes
  const limpa = (s: string) => s.replace(/−/g, '-').replace(/›/g, '>').replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
  const larg = doc.internal.pageSize.getWidth()
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(15, 118, 110)
  doc.text(limpa(rel.titulo), 14, 16)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(60)
  doc.text(limpa(rel.subtitulo), 14, 22)
  doc.setFontSize(8); doc.setTextColor(120)
  doc.text(`Gerado em ${rel.geradoEm}`, 14, 27)
  autoTable(doc, {
    startY: 31, theme: 'grid', tableWidth: 110,
    head: [['Resumo do período', '']], body: rel.resumo.map((x) => [x.rotulo, limpa(x.valor)]),
    headStyles: { fillColor: [15, 118, 110] }, styles: { fontSize: 9 }, columnStyles: { 1: { halign: 'right' } },
  })
  for (const s of rel.secoes) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let y = ((doc as any).lastAutoTable?.finalY ?? 30) + 10
    if (y > doc.internal.pageSize.getHeight() - 30) { doc.addPage(); y = 16 }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(15, 23, 42)
    doc.text(limpa(s.titulo), 14, y)
    if (s.descricao) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(110); doc.text(limpa(s.descricao), 14, y + 4.5) }
    const alinhar = Object.fromEntries(s.colunas.map((c, i) => [i, { halign: (c.tipo === 'moeda' || c.tipo === 'percent' || c.tipo === 'numero' ? 'right' : 'left') as 'right' | 'left' }]))
    autoTable(doc, {
      startY: y + (s.descricao ? 7 : 3), theme: 'striped',
      head: [s.colunas.map((c) => limpa(c.titulo))],
      body: s.linhas.length ? s.linhas.map((l) => l.map((v, i) => limpa(formatarValor(v, s.colunas[i].tipo)))) : [[{ content: 'Sem dados neste período.', colSpan: s.colunas.length }]],
      foot: s.totais ? [s.totais.map((v, i) => limpa(formatarValor(v, s.colunas[i].tipo)))] : undefined,
      showFoot: 'lastPage',
      headStyles: { fillColor: [15, 118, 110], textColor: 255 }, footStyles: { fillColor: [226, 232, 240], textColor: 20, fontStyle: 'bold' },
      styles: { fontSize: 8, cellPadding: 1.6, overflow: 'linebreak' }, columnStyles: alinhar,
      margin: { left: 14, right: 14 },
    })
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const yFim = ((doc as any).lastAutoTable?.finalY ?? 30) + 8
  doc.setFontSize(7); doc.setTextColor(120)
  doc.text(doc.splitTextToSize(limpa(rel.aviso), larg - 28), 14, Math.min(yFim, doc.internal.pageSize.getHeight() - 12))
  const total = doc.getNumberOfPages()
  for (let i = 1; i <= total; i++) {
    doc.setPage(i); doc.setFontSize(7); doc.setTextColor(140)
    doc.text(`Página ${i} de ${total}`, larg - 14, doc.internal.pageSize.getHeight() - 6, { align: 'right' })
  }
  return doc.output('blob')
}
