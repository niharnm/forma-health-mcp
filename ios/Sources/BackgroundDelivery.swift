import Foundation

struct BackgroundDelivery {
    let attempt = UUID()
    private(set) var failedTopics = Set<String>()

    mutating func record(topic: String, enabled: Bool, attempt: UUID) {
        guard attempt == self.attempt, !enabled else { return }
        failedTopics.insert(topic)
    }
}
