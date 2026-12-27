import Foundation

/// Accept success only for the approved log and the exact local dates sent.
struct UploadReceipt: Decodable {
    struct Day: Decodable {
        let date: String
        let received_fields: [String]
    }
    let log_code: String
    let last_synced_at: String
    let days: [Day]

    static func verified(_ data: Data, for body: Data, logCode: String) throws -> (Date, [Day]) {
        struct Request: Decodable {
            struct SentDay: Decodable { let date: String }
            let days: [SentDay]
        }
        let receipt = try JSONDecoder().decode(Self.self, from: data)
        let sent = try JSONDecoder().decode(Request.self, from: body)
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard receipt.log_code == logCode,
              !receipt.days.isEmpty,
              receipt.days.allSatisfy({ !$0.received_fields.isEmpty }),
              sent.days.map(\.date).sorted() == receipt.days.map(\.date).sorted(),
              let instant = formatter.date(from: receipt.last_synced_at) else {
            throw URLError(.badServerResponse)
        }
        return (instant, receipt.days.sorted { $0.date > $1.date })
    }
}
