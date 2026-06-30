declare module 'h5p-standalone' {
  interface H5POptions {
    h5pJsonPath: string;
    frameJs?: string;
    frameCss?: string;
    id?: string;
  }

  export class H5P {
    constructor(el: HTMLElement, options: H5POptions): Promise<void>;
  }
}
