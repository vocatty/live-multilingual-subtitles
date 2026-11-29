class PcmCaptureWorkletProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input.length > 0 && input[0]?.length > 0) {
      const left = new Float32Array(input[0].length);
      left.set(input[0]);
      if (input.length >= 2 && input[1]?.length === left.length) {
        const right = new Float32Array(input[1].length);
        right.set(input[1]);
        this.port.postMessage({ left, right }, [left.buffer, right.buffer]);
      } else {
        this.port.postMessage({ left, right: null }, [left.buffer]);
      }
    }
    return true;
  }
}

registerProcessor('lbs-pcm-processor', PcmCaptureWorkletProcessor);
