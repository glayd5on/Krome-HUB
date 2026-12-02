/** Copy and layout for the pages built from #media-pane-template. */
export const MEDIA_PLATFORMS = [
  {
    id: 'youtube',
    title: 'YouTube',
    subtitle: 'Vídeos até 4K, originais ou prontos pra edição.',
    kind: 'Vídeo',
    inputLabel: 'Link do vídeo, Short ou live do YouTube',
    placeholder: 'Cole o link de um vídeo, Short ou live',
    orientation: 'landscape',
    examples: [
      { label: 'Big Buck Bunny · 4K', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' },
      { label: 'Alan Walker · Faded', url: 'https://www.youtube.com/watch?v=60ItHLz5WEA' },
    ],
  },
  {
    id: 'instagram',
    title: 'Instagram',
    subtitle: 'Reels e vídeos na resolução original.',
    kind: 'Reel',
    inputLabel: 'Link do Reel ou vídeo do Instagram',
    placeholder: 'Cole o link de um Reel ou vídeo',
    orientation: 'portrait',
    hasSession: true,
    examples: [
      { label: 'Maurício Meirelles · Reel', url: 'https://www.instagram.com/maumeirelles/reel/DdCyg1CRBoz/' },
    ],
  },
  {
    id: 'tiktok',
    title: 'TikTok',
    subtitle: 'Vídeos em MP4, o áudio em MP3, ou só o trecho que importa.',
    kind: 'Vídeo',
    inputLabel: 'Link do vídeo do TikTok',
    placeholder: 'Cole o link de um vídeo do TikTok',
    orientation: 'portrait',
    examples: [],
  },
  {
    id: 'pinterest',
    title: 'Pinterest',
    subtitle: 'Baixe vídeos em MP4 e imagens em JPG.',
    kind: 'Pin de vídeo',
    inputLabel: 'Link do Pin do Pinterest',
    placeholder: 'Cole o link de um Pin ou pin.it',
    orientation: 'portrait',
    examples: [],
  },
];
