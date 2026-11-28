import { describe, expect, it } from 'vitest'
import { detectarParcela, parseCSV, parseOFX } from './importar'

describe('parseCSV', () => {
  it('lê o formato do Nubank', () => {
    const csv = 'date,title,amount\n2027-03-05,Mercado Exemplo,152.30\n2027-03-06,Loja X - Parcela 2/5,99.90\n2027-03-07,Pagamento recebido,-500.00'
    const r = parseCSV(csv)
    expect(r).toHaveLength(3)
    expect(r[0]).toMatchObject({ data: '2027-03-05', descricao: 'Mercado Exemplo', valorCents: 15230 })
    expect(r[1].parcela).toEqual({ n: 2, total: 5 })
    expect(r[2].valorCents).toBe(-50000)
  })
  it('lê planilha brasileira com ;', () => {
    const csv = 'Data;Descrição;Valor\n05/03/2027;"Posto, Centro";"1.234,56"'
    expect(parseCSV(csv)[0]).toMatchObject({ data: '2027-03-05', descricao: 'Posto, Centro', valorCents: 123456 })
  })
  it('avisa quando não acha as colunas', () => expect(() => parseCSV('a,b\n1,2')).toThrow())
})

describe('parseOFX', () => {
  it('lê transações (compra negativa vira gasto positivo)', () => {
    const ofx = `<OFX><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20270305120000[-3:BRT]<TRNAMT>-45.90<MEMO>PADARIA EXEMPLO</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20270310<TRNAMT>300.00<MEMO>PAGAMENTO</STMTTRN>
</BANKTRANLIST></OFX>`
    const r = parseOFX(ofx)
    expect(r).toEqual([
      { data: '2027-03-05', descricao: 'PADARIA EXEMPLO', valorCents: 4590, parcela: undefined },
      { data: '2027-03-10', descricao: 'PAGAMENTO', valorCents: -30000, parcela: undefined },
    ])
  })
})

describe('detectarParcela', () => {
  it.each([['Loja PARC 03/10', { n: 3, total: 10 }], ['Parcela 1/2', { n: 1, total: 2 }], ['Data 2027', undefined], ['11/09 algo', undefined]])(
    '%s', (d, r) => expect(detectarParcela(d)).toEqual(r))
})
