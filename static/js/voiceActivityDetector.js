'use strict';

const EventTargetPolyfill = require('./eventTargetPolyfill');

class VoiceActivityDetector extends EventTargetPolyfill {
  constructor(options = {}) {
    super();
    this._warn = options.warn || (() => {});
    this._speakingThreshold = options.speakingThreshold || 10;
    this._silenceThreshold = options.silenceThreshold || 4;
    this._silenceDelay = options.silenceDelay || 1500;
    this._isSpeaking = false;
    this._silenceStartTime = null;
    this._audioContext = null;
    this._analyser = null;
    this._source = null;
    this._dataArray = null;
    this._rafId = null;
  }

  get isSpeaking() {
    return this._isSpeaking;
  }

  setStream(stream) {
    this._disconnect();
    this._isSpeaking = false;
    this._silenceStartTime = null;
    if (!stream || stream.getAudioTracks().length === 0) return;
    if (!this._audioContext || this._audioContext.state === 'closed') {
      this._audioContext = new AudioContext();
    }
    if (this._audioContext.state === 'suspended') {
      this._audioContext.resume();
    }
    this._analyser = this._audioContext.createAnalyser();
    this._analyser.fftSize = 256;
    this._dataArray = new Uint8Array(this._analyser.fftSize);
    this._source = this._audioContext.createMediaStreamSource(stream);
    this._source.connect(this._analyser);
    this._destination = this._audioContext.createMediaStreamDestination();
    this._source.connect(this._destination);
    this._startAnalysis();
  }

  _disconnect() {
    if (this._rafId != null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._source) {
      this._source.disconnect();
      this._source = null;
    }
    if (this._analyser) {
      this._analyser.disconnect();
      this._analyser = null;
    }
    this._destination = null;
    this._dataArray = null;
  }

  _startAnalysis() {
    const analyze = () => {
      this._rafId = requestAnimationFrame(analyze);
      if (!this._analyser || !this._dataArray) {
        this._warn('_startAnalysis: _analyser or _dataArray is null during analysis loop');
        return;
      }
      this._analyser.getByteTimeDomainData(this._dataArray);
      // Compute RMS amplitude (deviation from 128 center).
      let sumSquares = 0;
      for (let i = 0; i < this._dataArray.length; i++) {
        const deviation = this._dataArray[i] - 128;
        sumSquares += deviation * deviation;
      }
      const rms = Math.sqrt(sumSquares / this._dataArray.length);
      this.dispatchEvent(Object.assign(new CustomEvent('level'), {rms}));
      this._processLevel(rms);
    };
    this._rafId = requestAnimationFrame(analyze);
  }

  _processLevel(rms) {
    if (!this._isSpeaking) {
      if (rms > this._speakingThreshold) {
        this._isSpeaking = true;
        this._silenceStartTime = null;
        this.dispatchEvent(
            Object.assign(new CustomEvent('speakingstatechanged'), {isSpeaking: true})
        );
      }
    } else if (rms < this._silenceThreshold) {
      if (this._silenceStartTime == null) {
        this._silenceStartTime = performance.now();
      } else if (performance.now() - this._silenceStartTime >= this._silenceDelay) {
        this._isSpeaking = false;
        this._silenceStartTime = null;
        this.dispatchEvent(
            Object.assign(new CustomEvent('speakingstatechanged'), {isSpeaking: false})
        );
      }
    } else {
      this._silenceStartTime = null;
    }
  }

  get mixedStream() {
    return this._destination ? this._destination.stream : null;
  }

  startDummyTone() {
    if (!this._audioContext || !this._analyser || !this._destination) {
      throw new Error(
          'startDummyTone: called before setStream() — audio nodes not initialized');
    }
    this.stopDummyTone();
    this._dummyOscillator = this._audioContext.createOscillator();
    this._dummyGain = this._audioContext.createGain();
    this._dummyOscillator.frequency.value = 440;
    this._dummyGain.gain.value = 0.5;
    this._dummyOscillator.connect(this._dummyGain);
    this._dummyGain.connect(this._analyser);
    this._dummyGain.connect(this._destination);
    this._dummyOscillator.start();
  }

  stopDummyTone() {
    if (this._dummyOscillator) {
      this._dummyOscillator.stop();
      this._dummyOscillator.disconnect();
      this._dummyOscillator = null;
    }
    if (this._dummyGain) {
      this._dummyGain.disconnect();
      this._dummyGain = null;
    }
  }

  destroy() {
    this.stopDummyTone();
    this._disconnect();
    if (this._audioContext && this._audioContext.state !== 'closed') {
      this._audioContext.close();
    }
    this._audioContext = null;
    this._isSpeaking = false;
    this._silenceStartTime = null;
  }
}

module.exports = VoiceActivityDetector;
