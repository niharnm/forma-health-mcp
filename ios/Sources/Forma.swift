import SwiftUI
import HealthKit
import AuthenticationServices
import CryptoKit

private let host = URL(string:"https://forma-health-sync.roamingbluff64.chatgpt.site")!
private let storage = "com.formasync.phone"
private let vault:[String:Any] = [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:storage,kSecAttrAccount as String:"device"]

private struct Connection:Codable {
    let token:String
    let log_code:String
    static func load() -> Self? {
        var item:CFTypeRef?
        var query = vault
        query[kSecReturnData as String] = true
        guard SecItemCopyMatching(query as CFDictionary,&item) == errSecSuccess, let data = item as? Data else {return nil}
        return try? JSONDecoder().decode(Self.self,from:data)
    }
    func save() throws {
        var query = vault
        query[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        query[kSecValueData as String] = try JSONEncoder().encode(self)
        SecItemDelete(vault as CFDictionary)
        guard SecItemAdd(query as CFDictionary,nil) == errSecSuccess else {throw URLError(.cannotCreateFile)}
    }
}

@MainActor final class Model:NSObject,ObservableObject,ASWebAuthenticationPresentationContextProviding {
    static let shared = Model()
    private let reader = Reader()
    private var session:ASWebAuthenticationSession?
    private var observers = [HKObserverQuery]()
    private var active = Set(UserDefaults.standard.stringArray(forKey:"sharedTopics") ?? [])
    private var current:Task<Void,Never>?
    private var pending = false
    @Published private(set) var delivery = BackgroundDelivery()
    @Published var connecting = false
    @Published var saving = false
    @Published var receipt = [UploadReceipt.Day]()
    var changed: Bool { selected != active }
    var paused: Bool { active.isEmpty }
    @Published var selected = Set(UserDefaults.standard.stringArray(forKey:"sharedTopics") ?? [])
    @Published var logCode = Connection.load()?.log_code
    @Published var status = ""
    @Published var syncing = false
    @Published var last = UserDefaults.standard.object(forKey:"lastUpload") as? Date

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first ?? UIWindow()
    }

    func connect(){
        guard !connecting,logCode == nil else {return}
        connecting = true
        status = ""
        let verifier = UUID().uuidString + UUID().uuidString
        let challenge = Data(SHA256.hash(data:Data(verifier.utf8))).base64EncodedString()
            .replacingOccurrences(of:"+",with:"-").replacingOccurrences(of:"/",with:"_").replacingOccurrences(of:"=",with:"")
        let url = host.appendingPathComponent("iphone").appending(queryItems:[URLQueryItem(name:"challenge",value:challenge)])
        session = ASWebAuthenticationSession(url:url,callbackURLScheme:"forma-health-ios") { url,_ in
            Task { @MainActor in
                defer { self.session = nil; self.connecting = false }
                guard let url, url.scheme == "forma-health-ios", url.host=="paired",
                      let code = URLComponents(url:url,resolvingAgainstBaseURL:false)?.queryItems?.first(where:{$0.name=="code"})?.value else {
                    self.status = "Connection cancelled. No readings sent."
                    return
                }
                do {
                    var r = URLRequest(url:host.appendingPathComponent("iphone/token"))
                    r.httpMethod = "POST"
                    r.setValue("application/json",forHTTPHeaderField:"Content-Type")
                    r.httpBody = try JSONEncoder().encode(["code":code,"verifier":verifier])
                    let (data,response) = try await URLSession.shared.data(for:r)
                    guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
                    let pair = try JSONDecoder().decode(Connection.self,from:data)
                    try pair.save()
                    self.active = []
                    self.selected = []
                    self.last = nil
                    UserDefaults.standard.removeObject(forKey:"sharedTopics")
                    UserDefaults.standard.removeObject(forKey:"lastUpload")
                    self.logCode = pair.log_code
                    self.status = "Choose what to share."
                } catch {self.status = "Could not connect. Please try again."}
            }
        }
        session?.presentationContextProvider = self
        if session?.start() != true {
            connecting = false
            session = nil
            status = "Could not open sign-in. Try again."
        }
    }

    func apply() async {
        guard HKHealthStore.isHealthDataAvailable() else {status = "Health is unavailable."; return}
        guard !saving,let account=logCode else {return}
        saving = true
        defer {saving=false}
        let requested = selected
        active = []
        current?.cancel()
        if let current {await current.value}
        for observer in observers {reader.store.stop(observer)}
        observers.removeAll()
        delivery = BackgroundDelivery()
        try? await reader.store.disableAllBackgroundDelivery()
        UserDefaults.standard.removeObject(forKey:"sharedTopics")
        guard !requested.isEmpty else {status = "Sharing paused.";return}
        do {
            let types = Set<HKObjectType>(Topic.all.filter { requested.contains($0.id) }.map { $0.type })
            try await reader.store.requestAuthorization(toShare:[],read:types)
            guard logCode==account else {return}
            active = requested
            UserDefaults.standard.set(Array(active),forKey:"sharedTopics")
            observe()
            await sync()
        } catch {status = "Check Health access and try again."}
    }

    func observe() {
        guard logCode != nil,observers.isEmpty else{return}
        for topic in Topic.all where active.contains(topic.id) {
            let query = HKObserverQuery(sampleType:topic.type,predicate:nil) { _,done,error in
                guard error==nil else {done();return}
                Task { @MainActor in await self.sync();done() }
            }
            observers.append(query)
            reader.store.execute(query)
            let attempt = delivery.attempt
            let label = topic.label
            reader.store.enableBackgroundDelivery(for:topic.type,frequency:.immediate) { enabled, _ in
                guard !enabled else { return }
                Task { @MainActor in
                    self.delivery.record(topic: label, enabled: enabled, attempt: attempt)
                }
            }
        }
    }

    func sync() async {
        guard !active.isEmpty,let connection = Connection.load() else{return}
        if let current {pending=true;await current.value;return}
        let topics = Topic.all.filter {active.contains($0.id)}
        let run = Task { @MainActor in
            syncing = true
            defer {syncing=false; current=nil}
            repeat {
                pending=false
                do {
                    guard let body = try await reader.payload(topics) else {status="No readings yet. Check Health access or unlock your phone.";return}
                    try Task.checkCancellation()
                    var r = URLRequest(url:host.appendingPathComponent("ingest"),timeoutInterval:20)
                    r.httpMethod="POST"
                    r.setValue("application/json",forHTTPHeaderField:"Content-Type")
                    r.setValue("Bearer "+connection.token,forHTTPHeaderField:"Authorization")
                    r.httpBody=body
                    let (data,response) = try await URLSession.shared.data(for:r)
                    try Task.checkCancellation()
                    guard connection.log_code == logCode else {return}
                    let code = (response as? HTTPURLResponse)?.statusCode
                    guard code==200 else {
                        if code==401 || code==403 {
                            disconnect()
                            status="Access ended. Reconnect to resume sharing."
                        } else if code==413 {
                            status="Log full. Export your records from Forma before clearing space."
                        } else {
                            status="Upload failed. Check your connection and try again."
                        }
                        return
                    }
                    guard let verified = try? UploadReceipt.verified(data,for:body,logCode:connection.log_code) else {
                        status="Could not verify this upload. Check the log code in Forma."
                        return
                    }
                    last=verified.0
                    receipt=verified.1
                    UserDefaults.standard.set(last,forKey:"lastUpload")
                    status="Synced with Forma"
                } catch {if !Task.isCancelled {status="Sync interrupted. Try again when unlocked."};return}
            } while pending && !Task.isCancelled
        }
        current=run
        await run.value
    }

    func disconnect() {
        current?.cancel()
        for observer in observers {reader.store.stop(observer)}
        observers.removeAll()
        delivery = BackgroundDelivery()
        reader.store.disableAllBackgroundDelivery {_,_ in }
        SecItemDelete(vault as CFDictionary)
        active=[];selected=[];logCode=nil;last=nil;receipt=[]
        UserDefaults.standard.removeObject(forKey:"sharedTopics")
        UserDefaults.standard.removeObject(forKey:"lastUpload")
        status="Disconnected on this phone. Revoke the iPhone token in Forma Connections."
    }
}

@MainActor final class Delegate:NSObject,UIApplicationDelegate {
    func application(_ application:UIApplication,didFinishLaunchingWithOptions options:[UIApplication.LaunchOptionsKey:Any]?=nil)->Bool{
        Model.shared.observe()
        return true
    }
}

@main struct FormaApp: App {
    @UIApplicationDelegateAdaptor(Delegate.self) var delegate
    @StateObject private var model = Model.shared
    @Environment(\.scenePhase) private var phase
    @State private var confirmDisconnect = false
    @State private var copied = false

    private var coach: some View {
        Section {
            Label("Forma Sync", systemImage: "heart.fill")
                .font(.title.bold()).foregroundStyle(.pink)
            if let code = model.logCode {
                LabeledContent("Log code", value: code).monospacedDigit()
                if let last = model.last {
                    LabeledContent("Last confirmed upload") {
                        Text(last, style: .relative)
                    }
                }
                if !model.paused {
                    Button {
                        Task { await model.sync() }
                    } label: {
                        Label(model.syncing ? "Syncing…" : "Sync now", systemImage: "arrow.triangle.2.circlepath")
                    }.disabled(model.syncing || model.saving || model.changed)
                }
                if model.changed {
                    Text("Save your changes below to update sharing.").font(.footnote)
                } else if model.paused {
                    Text("Sharing is off. Choose the readings you want to share below.").font(.footnote)
                }
            } else {
                Text("Sign in to the same Forma log as your assistant. You choose which readings leave your iPhone.")
                Button(model.connecting ? "Connecting…" : "Connect Forma") {
                    model.connect()
                }.buttonStyle(.borderedProminent).disabled(model.connecting)
            }
            if !model.status.isEmpty { Text(model.status).font(.footnote).foregroundStyle(.secondary) }
            if !model.delivery.failedTopics.isEmpty {
                Text("Background updates unavailable for \(model.delivery.failedTopics.sorted().joined(separator: ", ")). Open Forma to sync.")
                    .font(.footnote)
            }
            ForEach(model.receipt, id: \.date) { day in
                DisclosureGroup(day.date + " · " + String(day.received_fields.count) + " topics") {
                    ForEach(day.received_fields, id: \.self) { key in
                        Label(Topic.all.first(where: { $0.id == key })?.label ?? key,
                              systemImage: "checkmark.circle").foregroundStyle(.green)
                    }
                }
            }
        } footer: {
            Text("iOS schedules background updates. Unlock your phone and tap Sync now before a time-sensitive check-in.")
        }
    }

    private var sharing: some View {
        Section {
            Button("Select all") { model.selected = Set(Topic.all.map(\.id)) }
            Button("Clear choices") { model.selected = [] }
            ForEach(Set(Topic.all.map(\.group)).sorted(), id: \.self) { group in
                let topics = Topic.all.filter { $0.group == group }
                DisclosureGroup {
                    ForEach(topics) { topic in
                        Toggle(topic.label, isOn: Binding(get: { model.selected.contains(topic.id) }, set: { enabled in
                            if enabled { model.selected.insert(topic.id) } else { model.selected.remove(topic.id) }
                        }))
                    }
                } label: {
                    LabeledContent(group, value: "\(topics.filter { model.selected.contains($0.id) }.count) / \(topics.count)")
                }
            }
        } header: {
            Text("Share with Forma and connected assistants")
        } footer: {
            Text("Forma Sync stores selected summaries and workouts. The operator can access them. Changing sharing affects future uploads. Manage past records in your log.")
        }.disabled(model.saving)
    }

    var body: some Scene {
        WindowGroup {
            NavigationStack {
                List {
                    coach
                    if model.logCode != nil { sharing }
                    Section("Assistant access") {
                        Button {
                            UIPasteboard.general.string = host.appendingPathComponent("api/mcp").absoluteString
                            copied = true
                        } label: {
                            Label(copied ? "MCP link copied" : "Copy MCP link", systemImage: "doc.on.doc")
                        }
                        Text("Paste this link in your assistant’s MCP settings and choose OAuth. Check that your log codes match.").font(.footnote)
                        Link("Manage connections and records", destination: host)
                        Link("Privacy and hosted storage", destination: host.appendingPathComponent("privacy"))
                    }
                    if model.logCode != nil {
                        Button("Disconnect this phone", role: .destructive) { confirmDisconnect = true }
                            .disabled(model.saving)
                            .confirmationDialog("Stop uploads and remove this phone’s key?", isPresented: $confirmDisconnect) {
                                Button("Disconnect", role: .destructive) { model.disconnect() }
                            } message: {
                                Text("Existing records remain in Forma. Revoke the iPhone connection in the web dashboard.")
                            }
                    }
                }
                .safeAreaInset(edge: .bottom) {
                    if model.logCode != nil && model.changed {
                        Button(model.saving ? "Saving…" : model.selected.isEmpty ? "Pause sharing" : "Save and sync · \(model.selected.count)") {
                            Task { await model.apply() }
                        }
                        .disabled(model.saving)
                        .buttonStyle(.borderedProminent).controlSize(.large).padding().frame(maxWidth: .infinity).background(.regularMaterial)
                    }
                }
                .navigationTitle("Forma").navigationBarTitleDisplayMode(.inline).tint(.orange)
            }.onChange(of: phase) { _, value in
                if value == .active && !model.saving { Task { await model.sync() } }
            }
        }
    }
}
