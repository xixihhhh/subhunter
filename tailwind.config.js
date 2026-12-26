/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        alabaster: '#F7F6F2',
        paper: '#FFFFFF',
        stonepaper: '#F0EEE7',
        hairline: '#E2DFD7',
        obsidian: '#09090B',
        obsidianCard: '#111114',
        obsidianSub: '#18181C',
        obsidianLine: '#242429',
        ink: '#0C0C0E',
        vermilion: '#DC2626',
        forest: '#15803D',
      },
      fontFamily: {
        serif: [
          'Georgia',
          'Baskerville',
          '"Times New Roman"',
          '"Songti SC"',
          '"Noto Serif SC"',
          'serif',
        ],
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Text"',
          '"Helvetica Neue"',
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Microsoft YaHei"',
          'sans-serif',
        ],
        mono: [
          '"SF Mono"',
          'ui-monospace',
          '"JetBrains Mono"',
          'Menlo',
          'Monaco',
          'Consolas',
          'monospace',
        ],
      },
    },
  },
  plugins: [],
};
