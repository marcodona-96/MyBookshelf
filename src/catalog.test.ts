import { describe, expect, it } from 'vitest'
import { normalizeIsbn, parseBookSearch, toIsbn10, toIsbn13 } from './catalog'

describe('riconoscimento delle edizioni', () => {
  it('normalizza ISBN-13 e ISBN-10 verificando anche le cifre di controllo', () => {
    expect(normalizeIsbn('978-88-310-0338-4')).toBe('9788831003384')
    expect(normalizeIsbn('0-8044-2957-x')).toBe('080442957X')
    expect(normalizeIsbn('9788831003385')).toBeUndefined()
    expect(normalizeIsbn('0804429570')).toBeUndefined()
    expect(normalizeIsbn('1234567890128')).toBeUndefined()
  })

  it('riconosce ISBN formattati e prefissi, lasciando numeri brevi come 1984 ai titoli', () => {
    expect(parseBookSearch(' ISBN-13: 978-88-043-7631-6 ')).toEqual({ kind: 'isbn', isbn: '9788804376316' })
    expect(parseBookSearch('ISBN 10: 0-8044-2957-x')).toEqual({ kind: 'isbn', isbn: '080442957X' })
    expect(parseBookSearch('8804 37631 7')).toEqual({ kind: 'isbn', isbn: '8804376317' })
    expect(parseBookSearch('1984')).toEqual({ kind: 'text', text: '1984' })
  })

  it.each(['9788804376317', '978880437631', 'ISBN: abc', 'ISBN-13: 8804376317'])('segnala esplicitamente un codice non valido: %s', query => {
    expect(parseBookSearch(query)).toEqual({ kind: 'invalid-isbn' })
  })

  it('riconosce come equivalenti solo ISBN-10 e ISBN-13 della stessa edizione', () => {
    expect(toIsbn13('8804376317')).toBe('9788804376316')
    expect(toIsbn13('9788804376316')).toBe('9788804376316')
    expect(toIsbn13('0-8044-2957-X')).toBe('9780804429573')
    expect(toIsbn13('9788804378587')).not.toBe(toIsbn13('8804376317'))
    expect(toIsbn13('9788804376317')).toBeUndefined()
  })

  it('converte ISBN-13 in ISBN-10, inclusa la cifra finale X', () => {
    expect(toIsbn10('978-8863113853')).toBe('8863113858')
    expect(toIsbn13('8863113858')).toBe('9788863113853')
    expect(toIsbn10('9780804429573')).toBe('080442957X')
    expect(toIsbn10('8863113858')).toBe('8863113858')
    expect(toIsbn10('9788863113854')).toBeUndefined()
    expect(toIsbn10('9798841146032')).toBeUndefined()
  })
})
