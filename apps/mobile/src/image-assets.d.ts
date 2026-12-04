declare module '*.webp' {
  const source: import('react-native').ImageSourcePropType;
  export default source;
}

declare module '*.ttf' {
  const source: number;
  export default source;
}

declare module '*.woff2' {
  const source: number;
  export default source;
}
