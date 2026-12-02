import AVFoundation
import Foundation

// Generate audio and word markers in the same synthesis pass. No microphone or network.
let args = CommandLine.arguments
 guard args.count == 4 else { fputs("Usage: speech text-file wav-file timing-file\n", stderr); exit(2) }
let text = try String(contentsOfFile: args[1], encoding: .utf8)
let synth = AVSpeechSynthesizer()
let utterance = AVSpeechUtterance(string: text)
utterance.voice = AVSpeechSynthesisVoice(identifier: "com.apple.voice.compact.en-US.Samantha") ?? AVSpeechSynthesisVoice(language: "en-US")
utterance.rate = 0.45
let lock = NSLock()
var finished = false
var failed: String? = nil
var file: AVAudioFile? = nil
var frames: Int64 = 0
var sampleRate = 22050.0
var bytesPerFrame = 4.0
var markers: [(Int, NSRange)] = []
synth.write(utterance, toBufferCallback: { buffer in
    lock.lock(); defer { lock.unlock() }
    guard let pcm = buffer as? AVAudioPCMBuffer else { failed = "Unexpected audio format"; finished = true; return }
    if pcm.frameLength == 0 { file = nil; finished = true; return }
    do {
        if file == nil {
            sampleRate = pcm.format.sampleRate
            bytesPerFrame = Double(pcm.format.streamDescription.pointee.mBytesPerFrame)
            file = try AVAudioFile(forWriting: URL(fileURLWithPath: args[2]), settings: [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: sampleRate, AVNumberOfChannelsKey: pcm.format.channelCount, AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false], commonFormat: pcm.format.commonFormat, interleaved: pcm.format.isInterleaved)
        }
        try file?.write(from: pcm)
        frames += Int64(pcm.frameLength)
    } catch { failed = error.localizedDescription; finished = true }
}, toMarkerCallback: { batch in
    lock.lock(); defer { lock.unlock() }
    for marker in batch where marker.mark == .word { markers.append((marker.byteSampleOffset, marker.textRange)) }
})
let deadline = Date().addingTimeInterval(40)
while Date() < deadline {
    lock.lock(); let done = finished; lock.unlock()
    if done { break }
    RunLoop.current.run(until: Date().addingTimeInterval(0.01))
}
lock.lock()
if !finished || failed != nil { fputs((failed ?? "Speech timed out") + "\n", stderr); exit(1) }
let source = text as NSString
let words: [[String: Any]] = markers.sorted { $0.0 < $1.0 }.compactMap { offset, range in
    guard range.location != NSNotFound && NSMaxRange(range) <= source.length else { return nil }
    return ["text": source.substring(with: range), "startMs": Double(offset) / bytesPerFrame / sampleRate * 1000]
}
let data = try JSONSerialization.data(withJSONObject: ["words": words, "durationMs": Double(frames) / sampleRate * 1000, "timingSource": "apple-word-markers"])
try data.write(to: URL(fileURLWithPath: args[3]))
lock.unlock()
