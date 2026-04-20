# @bytemd/plugin-wordcount

[![npm](https://img.shields.io/npm/v/@bytemd/plugin-wordcount.svg)](https://npm.im/@bytemd/plugin-wordcount)

ByteMD plugin to display real-time word count in status bar

## Usage

```js
import wordcount from '@bytemd/plugin-wordcount'
import { Editor } from 'bytemd'

new Editor({
  target: document.body,
  props: {
    plugins: [
      wordcount(),
      // ... other plugins
    ],
  },
})
```

## License

MIT
