import Foundation

let payload = Data(#"{"days":[{"date":"2026-12-26"},{"date":"2026-12-27"}]}"#.utf8)
let receipt = Data(#"{"log_code":"test","last_synced_at":"2026-12-27T23:00:00.000Z","days":[{"date":"2026-12-26","received_fields":["sleep"]},{"date":"2026-12-27","received_fields":["steps"]}]}"#.utf8)
let verified = try UploadReceipt.verified(receipt, for: payload, logCode: "test")
precondition(verified.1.first?.date == "2026-12-27")
precondition(verified.1.first?.received_fields == ["steps"])
precondition((try? UploadReceipt.verified(receipt, for: payload, logCode: "other")) == nil)
precondition((try? UploadReceipt.verified(receipt, for: Data(#"{"days":[{"date":"2026-12-27"}]}"#.utf8), logCode: "test")) == nil)
precondition((try? UploadReceipt.verified(Data("{}".utf8), for: payload, logCode: "test")) == nil)
print("Upload verification passed")

var delivery = BackgroundDelivery()
let attempt = delivery.attempt
delivery.record(topic: "Steps", enabled: false, attempt: attempt)
delivery.record(topic: "Sleep", enabled: true, attempt: attempt)
precondition(delivery.failedTopics == ["Steps"])
delivery = BackgroundDelivery()
delivery.record(topic: "Steps", enabled: false, attempt: attempt)
precondition(delivery.failedTopics.isEmpty)
print("Background delivery status passed")
