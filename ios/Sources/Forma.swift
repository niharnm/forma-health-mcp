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
    @Published var selected = Set(UserDefaults.standard.stringArray(forKey:"sharedTopics") ?? [])
    @Published var logCode = Connection.load()?.log_code
    @Published var status = ""
    @Published var syncing = false
    @Published var last = UserDefaults.standard.object(forKey:"lastUpload") as? Date

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first ?? UIWindow()
    }

    func connect(){
        let verifier = UUID().uuidString + UUID().uuidString
        let challenge = Data(SHA256.hash(data:Data(verifier.utf8))).base64EncodedString()
            .replacingOccurrences(of:"+",with:"-").replacingOccurrences(of:"/",with:"_").replacingOccurrences(of:"=",with:"")
        let url = host.appendingPathComponent("iphone").appending(queryItems:[URLQueryItem(name:"challenge",value:challenge)])
        session = ASWebAuthenticationSession(url:url,callbackURLScheme:"forma-health-ios") { url,_ in
            guard let url, url.host=="paired",let code = URLComponents(url:url,resolvingAgainstBaseURL:false)?.queryItems?.first(where:{$0.name=="code"})?.value else{return}
            Task { @MainActor in
                do {
                    var r = URLRequest(url:host.appendingPathComponent("iphone/token"))
                    r.httpMethod = "POST"
                    r.setValue("application/json",forHTTPHeaderField:"Content-Type")
                    r.httpBody = try JSONEncoder().encode(["code":code,"verifier":verifier])
                    let (data,_) = try await URLSession.shared.data(for:r)
                    let pair = try JSONDecoder().decode(Connection.self,from:data)
                    try pair.save()
                    self.logCode = pair.log_code
                    self.status = "Choose what to share."
                } catch {self.status = "Could not connect. Please try again."}
            }
        }
        session?.presentationContextProvider = self
        session?.start()
    }

    func apply() async {
        guard HKHealthStore.isHealthDataAvailable() else {status = "Health is unavailable."; return}
        let requested = selected
        current?.cancel()
        if let current {await current.value}
        for observer in observers {reader.store.stop(observer)}
        observers.removeAll()
        try? await reader.store.disableAllBackgroundDelivery()
        active = []
        UserDefaults.standard.removeObject(forKey:"sharedTopics")
        guard !requested.isEmpty else {status = "Sharing paused.";return}
        do {
            let types = Set<HKObjectType>(Topic.all.filter { requested.contains($0.id) }.map { $0.type })
            try await reader.store.requestAuthorization(toShare:[],read:types)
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
            reader.store.enableBackgroundDelivery(for:topic.type,frequency:.immediate) { _,_ in }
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
                    let (_,response) = try await URLSession.shared.data(for:r)
                    let code = (response as? HTTPURLResponse)?.statusCode
                    guard code==200 else {
                        if code==401 { disconnect() }
                        status="Upload failed. Check your connection."
                        return
                    }
                    last=Date()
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
        reader.store.disableAllBackgroundDelivery {_,_ in }
        SecItemDelete(vault as CFDictionary)
        active=[];selected=[];logCode=nil;last=nil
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

@main struct FormaApp:App {
    @UIApplicationDelegateAdaptor(Delegate.self) var delegate
    @StateObject private var model = Model.shared
    @Environment(\.scenePhase) private var phase
    var body:some Scene {
        WindowGroup {
            NavigationStack {
                List {
                    Section {
                        Label("Apple Health",systemImage:"heart.fill").foregroundStyle(.pink).font(.title2.bold())
                        if let code=model.logCode {
                            Text("Log · "+code).font(.caption.monospaced())
                            if let last=model.last {Text("Last upload \(last,style:.relative) ago")}
                            Button(model.syncing ? "Syncing…" : "Sync now"){Task{await model.sync()}}.disabled(model.syncing)
                        } else {
                            Text("Connect your coach once. Choose which daily readings to send in the background.")
                            Button("Connect Forma"){model.connect()}.buttonStyle(.borderedProminent)
                        }
                        if !model.status.isEmpty {Text(model.status).font(.footnote)}
                        Link("Privacy and hosted storage",destination:host.appendingPathComponent("privacy"))
                    }
                    if model.logCode != nil {
                        Section("Share with Forma and connected assistants") {
                            Text("Your selected summaries and workouts are stored by Forma Sync and accessible to its operator. Changes affect future uploads after you save.").font(.footnote)
                            Button("Select all"){model.selected=Set(Topic.all.map(\.id))}
                            Button("Clear choices"){model.selected=[]}
                            ForEach(Set(Topic.all.map(\.group)).sorted(),id:\.self){group in
                                DisclosureGroup(group){
                                    ForEach(Topic.all.filter{$0.group==group}){topic in
                                        Toggle(topic.label,isOn:Binding(get:{model.selected.contains(topic.id)},set:{enabled in
                                            if enabled {model.selected.insert(topic.id)} else {model.selected.remove(topic.id)}
                                        }))
                                    }
                                }
                            }
                        }
                        Button("Disconnect this phone",role:.destructive){model.disconnect()}
                    }
                }
                .safeAreaInset(edge:.bottom){
                    if model.logCode != nil {
                        Button(model.selected.isEmpty ? "Pause sharing" : "Save and sync · \(model.selected.count)"){Task{await model.apply()}}
                            .buttonStyle(.borderedProminent).controlSize(.large).padding().frame(maxWidth:.infinity).background(.regularMaterial)
                    }
                }
                .navigationTitle("Forma").tint(.orange)
            }.onChange(of:phase){_,value in if value == .active {Task{await model.sync()}}}
        }
    }
}
