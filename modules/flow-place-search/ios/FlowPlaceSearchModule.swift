import ExpoModulesCore
import MapKit

/// Where to look first: a point and how far around it (meters). Optional.
struct SearchNear: Record {
  @Field var latitude: Double = 0
  @Field var longitude: Double = 0
  @Field var radius: Double = 50_000
}

/// Searches Apple Maps for places (businesses, venues, landmarks and addresses) on the phone,
/// with Apple's own MapKit search: no account, key or location permission needed.
public class FlowPlaceSearchModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FlowPlaceSearch")

    AsyncFunction("searchAsync") { (query: String, near: SearchNear?) async throws -> [[String: Any]] in
      let text = query.trimmingCharacters(in: .whitespacesAndNewlines)
      if text.isEmpty { return [] }

      let request = MKLocalSearch.Request()
      request.naturalLanguageQuery = text
      request.resultTypes = [.pointOfInterest, .address]
      if let near = near {
        request.region = MKCoordinateRegion(
          center: CLLocationCoordinate2D(latitude: near.latitude, longitude: near.longitude),
          latitudinalMeters: near.radius,
          longitudinalMeters: near.radius
        )
      }

      let response: MKLocalSearch.Response
      do {
        response = try await MKLocalSearch(request: request).start()
      } catch {
        // No results (or no network) is not an error for the person typing.
        return []
      }

      return response.mapItems.prefix(15).map { item in
        let mark = item.placemark
        var result: [String: Any] = [
          "name": item.name ?? mark.name ?? text,
          "latitude": mark.coordinate.latitude,
          "longitude": mark.coordinate.longitude,
        ]
        let street = [mark.subThoroughfare, mark.thoroughfare].compactMap { $0 }.joined(separator: " ")
        let parts = [street, mark.locality ?? "", mark.administrativeArea ?? ""].filter { !$0.isEmpty }
        if !parts.isEmpty { result["address"] = parts.joined(separator: ", ") }
        if #available(iOS 18.0, *) {
          if let id = item.identifier?.rawValue { result["mapsId"] = id }
        }
        return result
      }
    }
  }
}
