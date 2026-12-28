import { defineConfig } from 'vite';

/**
 * Optional production site URL plugin:
 * When VITE_SITE_URL is set (e.g. https://tectonicimpact.com), converts relative
 * OpenGraph / Twitter image URLs into absolute URLs and injects og:url + canonical.
 */
function socialMetaUrlPlugin() {
  return {
    name: 'tectonic-social-meta-url',
    transformIndexHtml(html) {
      const raw = (process.env.VITE_SITE_URL || '').trim().replace(/\/+$/, '');
      if (!raw) return html;
      const ogImg = `${raw}/og-preview.png`;
      const out = html
        .replace(/(<meta\s+property="og:image"\s+content=")[^"]+(")/i, `$1${ogImg}$2`)
        .replace(/(<meta\s+name="twitter:image"\s+content=")[^"]+(")/i, `$1${ogImg}$2`);
      const extraTags = [
        `  <link rel="canonical" href="${raw}/" />`,
        `  <meta property="og:url" content="${raw}/" />`,
      ].join('\n');
      return out.replace('</head>', `${extraTags}\n</head>`);
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: 'public',
  plugins: [socialMetaUrlPlugin()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2020',
    minify: true,
    cssMinify: true,
    sourcemap: false,
    reportCompressedSize: true,
    assetsInlineLimit: 0,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'daily-manifest',
              test: /daily_manifest\.js$/,
            },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
  preview: {
    port: 4173,
    strictPort: false,
  },
});
