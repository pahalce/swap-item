class NodeFixedLengthStream extends TransformStream<Uint8Array, Uint8Array> {
  constructor(expected: number) {
    let left = expected;
    super({
      transform(chunk, controller) {
        left -= chunk.length;
        controller.enqueue(chunk);
      },
      flush(controller) {
        if (left !== 0) {
          controller.error(new TypeError("FixedLengthStream received a different length"));
        }
      },
    });
  }
}

Object.assign(globalThis, { FixedLengthStream: NodeFixedLengthStream });
