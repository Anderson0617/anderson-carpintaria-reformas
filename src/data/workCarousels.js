const imageUrls = import.meta.glob('../../assets/gallery/*/*.webp', {
  eager: true,
  import: 'default',
  query: '?url',
})

function galleryImages(folder, prefix, photos) {
  return photos.map(([width, height, alt], index) => {
    const base = `../../assets/gallery/${folder}/${prefix}-${index + 1}`
    const src = imageUrls[`${base}.webp`]
    const compact = imageUrls[`${base}-640.webp`]
    const compactWidth = Math.round((width * 640) / Math.max(width, height))

    return { src, srcSet: `${compact} ${compactWidth}w, ${src} ${width}w`, width, height, alt }
  })
}

export const deckCarousel = {
  title: 'Deck de hidromassagem em Angelim.',
  description: 'Estrutura inteiramente em Angelim, dois bancos integrados, duas portas estilo veneziana para acesso técnico, acabamento com cortes em 45° e escada de quatro pisadas com 90 cm de altura total.',
  images: galleryImages('deck-hidromassagem', 'SEO', [
    [1200, 903, 'Banheira de hidromassagem apoiada na base antes da montagem do deck'],
    [1200, 903, 'Estrutura aberta de Angelim em torno da banheira e apoios para a escada'],
    [1200, 903, 'Deck em montagem com as laterais revestidas e os quatro degraus abertos'],
    [1200, 903, 'Vista lateral do deck com duas portas venezianas de acesso técnico'],
    [1200, 675, 'Portas venezianas de Angelim prontas para instalação'],
    [1200, 903, 'Banco integrado e encontro em 45 graus entre as tábuas no canto do deck'],
    [903, 1200, 'Deck de Angelim finalizado com banco integrado e escada de quatro pisadas'],
  ]),
}

export const cabinetCarousel = {
  id: 'gabinete-angelim',
  title: 'Gabinete e portas em Angelim.',
  description: 'Gabinete, compartimento técnico para casa de máquinas com tampa articulada e conjunto de portas de vai e vem para balcão, estilo alambrado.',
  overlayRotation: true,
  fit: 'contain',
  images: galleryImages('gabinete-angelim', 'POGA', [
    [1200, 903, 'Vista lateral do gabinete com as portas de correr de Angelim fechadas'],
    [1200, 903, 'Porta de correr aberta mostrando as prateleiras internas do gabinete'],
    [1200, 903, 'Tampa articulada aberta mostrando a casa de máquinas junto à piscina'],
    [1200, 903, 'Casa de máquinas ao lado da piscina com a tampa de madeira fechada'],
  ]),
}

export const trussCarousel = {
  id: 'tesoura-cambara',
  title: 'Montagem de tesoura no chão.',
  description: 'Encaixes tradicionais tipo mão-amiga, madeira Cambará nobre, seção de 7 × 15 cm e linha inferior de 12 metros.',
  overlayRotation: true,
  fit: 'contain',
  images: galleryImages('tesoura-cambara', 'URA', [
    [1200, 903, 'Peças longas de Cambará sobre cavaletes durante a montagem da tesoura'],
    [903, 1200, 'Vista ao longo de duas peças de Cambará alinhadas para o encaixe da tesoura'],
    [675, 1200, 'Vista lateral do encontro inclinado entre duas peças da tesoura'],
    [903, 1200, 'Vista superior do encaixe central da tesoura com as escoras diagonais'],
    [675, 1200, 'Serra de esquadria montada na bancada para o corte das peças de Cambará'],
    [903, 1200, 'Encaixes e travamentos da tesoura vistos de cima durante a montagem no chão'],
    [903, 1200, 'Tesoura de Cambará sobre cavaletes, com a linha inferior e as peças diagonais visíveis'],
  ]),
}
