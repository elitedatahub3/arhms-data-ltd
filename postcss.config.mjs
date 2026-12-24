/** @type {import('postcss-load-config').Config} */
const config = {
    plugins: {
        tailwindcss: {},
        // Old Android WebViews ignore the `inset` shorthand that inset-0 compiles to.
        './postcss-inset-fallback.cjs': {},
        autoprefixer: {},
    },
}

export default config
