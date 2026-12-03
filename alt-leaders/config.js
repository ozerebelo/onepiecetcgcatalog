// Configuração do site. É o único ficheiro que precisas de editar.

/** ID da Google Sheet (está no endereço: /spreadsheets/d/<ID>/edit). */
export const SHEET_ID = '1xTdYfFZ0vEUMkUF7N-71Q65k43wB6mTZ3YQ6MewK2XY';

/**
 * Coleções mostradas no site, uma por separador da folha, pela ordem dos tabs (a primeira abre por
 * omissão). Cada separador precisa do cabeçalho Código, Leader ou Carta, e Tenho (ver o README).
 *  - id: aparece no endereço (?colecao=…) e no nome da cópia guardada em data/<id>.csv
 *  - gid: número do separador (no endereço da folha depois de #gid=)
 *  - publishedCsvUrl: opcional, link de "Ficheiro → Partilhar → Publicar na Web" (CSV) desse separador.
 *    A folha está partilhada com "qualquer pessoa com o link", e isso chega.
 */
export const COLLECTIONS = [
  {
    id: 'alt-leaders',
    title: 'Alt Leaders',
    gid: '0',
    description: 'A minha coleção de alt leaders do One Piece TCG.',
    publishedCsvUrl: '',
  },
  {
    id: 'akira-egawa',
    title: 'Akira Egawa',
    gid: '2',
    description: 'Cartas ilustradas por Akira Egawa.',
    publishedCsvUrl: '',
  },
];

/**
 * Endereços tentados por ordem até um responder com o separador:
 *  1. o link publicado da coleção (se existir);
 *  2. a versão publicada pelo ID (só responde se a folha estiver publicada na Web);
 *  3. a exportação direta em CSV (responde porque a folha está partilhada por link).
 */
export const csvUrls = (collection) =>
  [
    collection.publishedCsvUrl,
    `https://docs.google.com/spreadsheets/d/${SHEET_ID}/pub?gid=${collection.gid}&single=true&output=csv`,
    `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${collection.gid}`,
  ].filter(Boolean);

/** Link para abrir o separador da coleção na folha (rodapé da página). */
export const sheetUrl = (collection) => `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=${collection.gid}`;

/**
 * Sets só em japonês (valor da coluna Set): as imagens destas cartas vêm da lista oficial japonesa,
 * porque o mesmo código pode ser outra carta no site inglês.
 */
export const JAPANESE_IMAGE_SETS = ['BASE SHOP vol.1'];
