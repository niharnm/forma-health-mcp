import Foundation
import HealthKit

struct Topic: Identifiable {
    let id: String
    let group: String
    let label: String
    let operation: String
    let unit: String
    let type: HKSampleType

    static let identifiers = [
        "steps":"StepCount", "active_calories":"ActiveEnergyBurned", "resting_calories":"BasalEnergyBurned",
        "exercise_minutes":"AppleExerciseTime", "stand_minutes":"AppleStandTime", "flights":"FlightsClimbed",
        "walk_run_km":"DistanceWalkingRunning", "cycling_km":"DistanceCycling", "swim_km":"DistanceSwimming",
        "swim_strokes":"SwimmingStrokeCount", "wheelchair_km":"DistanceWheelchair", "pushes":"PushCount",
        "daylight_min":"TimeInDaylight", "resting_hr":"RestingHeartRate", "hrv":"HeartRateVariabilitySDNN",
        "heart_rate":"HeartRate", "walking_hr":"WalkingHeartRateAverage", "vo2_max":"VO2Max",
        "oxygen_pct":"OxygenSaturation", "breathing_rate":"RespiratoryRate", "weight":"BodyMass",
        "height_cm":"Height", "body_fat_pct":"BodyFatPercentage", "lean_mass_kg":"LeanBodyMass",
        "bmi":"BodyMassIndex", "waist_cm":"WaistCircumference", "body_temp_c":"BodyTemperature",
        "walking_speed":"WalkingSpeed", "walking_step_cm":"WalkingStepLength",
        "walking_asymmetry_pct":"WalkingAsymmetryPercentage","double_support_pct":"WalkingDoubleSupportPercentage",
        "running_speed":"RunningSpeed","running_power":"RunningPower","running_stride_cm":"RunningStrideLength",
        "running_contact_ms":"RunningGroundContactTime","running_vertical_cm":"RunningVerticalOscillation",
        "cycling_power":"CyclingPower","cycling_speed":"CyclingSpeed","cycling_cadence":"CyclingCadence",
        "health_water":"DietaryWater","health_kcal":"DietaryEnergyConsumed","health_protein":"DietaryProtein",
        "health_carbs":"DietaryCarbohydrates","health_fat":"DietaryFatTotal","saturated_fat":"DietaryFatSaturated",
        "monounsaturated_fat":"DietaryFatMonounsaturated","polyunsaturated_fat":"DietaryFatPolyunsaturated"
    ]
    static let all: [Topic] = {
        guard let url = Bundle.main.url(forResource:"health-types",withExtension:"json"),
              let bytes = try? Data(contentsOf:url),
              let table = try? JSONDecoder().decode([String:[String]].self,from:bytes) else { return [] }
        var result = [Topic(id:"workouts",group:"Activity",label:"Workouts",operation:"Sessions",unit:"",type:HKObjectType.workoutType())]
        for (id, row) in table {
            let suffix = identifiers[id] ?? "Dietary" + row[1].replacingOccurrences(of:" ",with:"")
            let type: HKSampleType? = id == "sleep" ? HKObjectType.categoryType(forIdentifier:.sleepAnalysis) :
                HKObjectType.quantityType(forIdentifier:HKQuantityTypeIdentifier(rawValue:"HKQuantityTypeIdentifier"+suffix))
            if let type { result.append(Topic(id:id,group:row[0],label:row[1],operation:row[2],unit:row[3],type:type)) }
        }
        return result.sorted { $0.label < $1.label }
    }()

    var healthUnit: HKUnit {
        switch unit {
        case "bpm","rpm","breaths/min": return HKUnit.count().unitDivided(by:.minute())
        case "ml/kg/min": return HKUnit.literUnit(with:.milli).unitDivided(by:.gramUnit(with:.kilo)).unitDivided(by:.minute())
        case "°C": return .degreeCelsius()
        case "µg": return .gramUnit(with:.micro)
        case "ml": return .literUnit(with:.milli)
        case "km/h": return HKUnit.meterUnit(with:.kilo).unitDivided(by:.hour())
        case "%": return .percent()
        default: return HKUnit(from:unit)
        }
    }
}

final class Reader {
    let store = HKHealthStore()

    func samples(_ type: HKSampleType, _ predicate: NSPredicate, limit:Int = HKObjectQueryNoLimit) async -> [HKSample] {
        await withCheckedContinuation { continuation in
            store.execute(HKSampleQuery(sampleType:type,predicate:predicate,limit:limit,
                sortDescriptors:[NSSortDescriptor(key:HKSampleSortIdentifierStartDate,ascending:false)]) { _,rows,_ in
                continuation.resume(returning:rows ?? [])
            })
        }
    }

    func value(_ topic: Topic, _ type: HKQuantityType, _ predicate: NSPredicate) async -> Double? {
        let quantity: HKQuantity?
        if topic.operation == "Latest" {
            let rows = await samples(type,predicate,limit:1)
            quantity = (rows.first as? HKQuantitySample)?.quantity
        } else {
            let sum = topic.operation == "Sum"
            quantity = await withCheckedContinuation { continuation in
                store.execute(HKStatisticsQuery(quantityType:type,quantitySamplePredicate:predicate,
                    options:sum ? .cumulativeSum : .discreteAverage) { _, stats, _ in
                    continuation.resume(returning:sum ? stats?.sumQuantity() : stats?.averageQuantity())
                })
            }
        }
        guard let quantity, quantity.is(compatibleWith:topic.healthUnit) else { return nil }
        let raw = quantity.doubleValue(for:topic.healthUnit)
        if topic.id == "steps" { return raw.rounded() }
        return (raw * (topic.unit == "%" ? 100 : 1) * 10000).rounded()/10000
    }

    func sleep(_ type:HKSampleType, _ start:Date, _ calendar:Calendar) async -> Double? {
        let noon = calendar.date(bySettingHour:12,minute:0,second:0,of:start)!
        let prior = calendar.date(byAdding:.day,value:-1,to:noon)!
        let predicate = HKQuery.predicateForSamples(withStart:prior,end:noon,options:.strictEndDate)
        let rows = await samples(type,predicate)
        var last = prior, seconds:TimeInterval = 0
        for case let row as HKCategorySample in rows.reversed() where [1,3,4,5].contains(row.value) {
            seconds += max(0,row.endDate.timeIntervalSince(max(row.startDate,last)))
            last = max(last,row.endDate)
        }
        return seconds > 0 ? min(24,seconds/3600) : nil
    }

    func session(_ workout:HKWorkout, day:String, clock:DateFormatter, includeHR:Bool) -> [String:Any] {
        let names:[HKWorkoutActivityType:String] = [.walking:"Walking",.running:"Running",.cycling:"Cycling",
            .traditionalStrengthTraining:"Strength",.functionalStrengthTraining:"Strength",.swimming:"Swimming",
            .yoga:"Yoga",.rowing:"Rowing",.hiking:"Hiking",.highIntensityIntervalTraining:"HIIT",.elliptical:"Elliptical"]
        let sport = names[workout.workoutActivityType] ?? "Workout \(workout.workoutActivityType.rawValue)"
        var row:[String:Any] = ["date":day,"time":clock.string(from:workout.startDate),"name":sport,
                                "sport":sport,"minutes":workout.duration/60]
        if includeHR, let hr = HKObjectType.quantityType(forIdentifier:.heartRate),
           let mean = workout.statistics(for:hr)?.averageQuantity() {
            row["average_hr"] = mean.doubleValue(for:HKUnit.count().unitDivided(by:.minute()))
        }
        return row
    }

    func payload(_ topics:[Topic]) async throws -> Data? {
        var calendar = Calendar(identifier:.gregorian)
        calendar.timeZone = .current
        let date = DateFormatter(), clock = DateFormatter()
        for f in [date,clock] { f.locale = Locale(identifier:"en_US_POSIX"); f.timeZone = calendar.timeZone }
        date.dateFormat = "yyyy-MM-dd"
        clock.dateFormat = "HH:mm"
        let today = calendar.startOfDay(for:Date())
        var days = [[String:Any]]()
        for offset in -2...0 {
            let start = calendar.date(byAdding:.day,value:offset,to:today)!
            let end = calendar.date(byAdding:.day,value:1,to:start)!
            let day = date.string(from:start)
            var row:[String:Any] = ["date":day]
            let predicate = HKQuery.predicateForSamples(withStart:start,end:end,options:.strictStartDate)
            for topic in topics {
                try Task.checkCancellation()
                if let type = topic.type as? HKQuantityType {
                    row[topic.id] = await value(topic,type,predicate)
                } else if topic.id == "sleep" {
                    row[topic.id] = await sleep(topic.type,start,calendar)
                } else if topic.id == "workouts" {
                    let results = await samples(topic.type,predicate,limit:100)
                    let workouts = results.compactMap { $0 as? HKWorkout }.filter { $0.duration > 0 }
                    if !workouts.isEmpty {
                        row["workouts"] = workouts.map { session($0,day:day,clock:clock,includeHR:topics.contains{$0.id=="heart_rate"}) }
                    }
                }
            }
            if row.count>1 { days.append(row) }
        }
        if days.isEmpty { return nil }
        return try JSONSerialization.data(withJSONObject:["timezone":calendar.timeZone.identifier,"days":days])
    }
}
