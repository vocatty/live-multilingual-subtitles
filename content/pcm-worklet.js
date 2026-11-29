class PcmCaptureWorkletProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input.length > 0 && input[0]?.length > 0) {
      const channel0 = input[0];
      const copy = new Float32Array(channel0.length);
      copy.set(channel0);
      this.port.postMessage(copy, [copy.buffer]);
    }
    return true;
  }
}

registerProcessor('lbs-pcm-processor', PcmCaptureWorkletProcessor);
