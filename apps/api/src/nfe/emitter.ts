// Fictitious rice mill: test data only, never a real company (BR-21)
export const EMITTER = {
  cUF: 42, // IBGE code of SC
  CNPJ: '12345678000195',
  xNome: 'BENEFICIADORA EXEMPLO LTDA',
  xFant: 'ARROZ EXEMPLO',
  IE: '255555555',
  CRT: 3, // 3 = normal tax regime (uses ICMS CST, not Simples Nacional CSOSN)
  ender: {
    xLgr: 'RODOVIA EXEMPLO',
    nro: '1000',
    xBairro: 'DISTRITO INDUSTRIAL',
    cMun: 4205407,
    xMun: 'FLORIANOPOLIS',
    UF: 'SC',
    CEP: '88000000',
    cPais: 1058,
    xPais: 'BRASIL',
  },
} as const;