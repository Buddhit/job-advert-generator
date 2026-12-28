# job-advert-generator



<!-- Auto Generated Below -->


## Overview

A button that writes a job advert from whatever the host page knows about the job, shows
it in a popup as it is written, and hands it back as HTML when the user presses Insert.

## Properties

| Property         | Attribute         | Description                                                                                                                  | Type                                    | Default     |
| ---------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ----------- |
| `endpoint`       | `endpoint`        | For local development and tests only. Left out, the deployed endpoint is used.                                               | `string`                                | `undefined` |
| `info`           | `info`            | What is known about the job: a sentence, or an object in any shape. The attribute takes plain text or a JSON object as text. | `string \| { [key: string]: unknown; }` | `undefined` |
| `integrationKey` | `integration-key` | The key given to this website. Without one, the endpoint refuses to write.                                                   | `string`                                | `undefined` |


## Events

| Event            | Description                                                                             | Type                             |
| ---------------- | --------------------------------------------------------------------------------------- | -------------------------------- |
| `advertInserted` | Fired when the user presses Insert. `detail.html` is the advert, safe to put in a page. | `CustomEvent<{ html: string; }>` |


## Slots

| Slot        | Description                                                                                                                                                                                                                |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `"trigger"` | The page's own button or link, used in place of the built-in button. While there is nothing to write from, the element has the class `job-advert-generator--disabled` for the page to style it by, and clicks are ignored. |


----------------------------------------------

*Built with [StencilJS](https://stenciljs.com/)*
