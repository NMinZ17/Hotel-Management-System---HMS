# HMS Database ERD

The diagram below shows the 28 tables in the PostgreSQL schema at `database/migrations/V001__init_hms_schema.sql`. See the [data dictionary](../docs/data_dictionary.md) for column types, nullability, defaults, and constraints. Lines represent foreign keys; junction tables represent many-to-many relationships.

```mermaid
erDiagram
    HOTEL {
        smallint hotel_id PK
        varchar name
    }
    ROOM_TYPE {
        bigint room_type_id PK
        varchar name UK
        smallint max_guests
        numeric base_price
    }
    ROOM {
        bigint room_id PK
        bigint room_type_id FK
        varchar room_number UK
        varchar housekeeping_status
        varchar maintenance_status
    }
    AMENITY {
        bigint amenity_id PK
        varchar name UK
    }
    ROOM_AMENITY {
        bigint room_id PK, FK
        bigint amenity_id PK, FK
    }
    ROLE {
        smallint role_id PK
        varchar code UK
    }
    APP_USER {
        bigint user_id PK
        varchar email UK
        text password_hash
    }
    USER_ROLE {
        bigint user_id PK, FK
        smallint role_id PK, FK
    }
    GUEST {
        bigint guest_id PK
        bigint user_id FK
        varchar full_name
    }
    EMPLOYEE {
        bigint employee_id PK
        bigint user_id FK
        varchar full_name
    }
    DISCOUNT {
        bigint discount_id PK
        varchar code UK
        varchar discount_type
    }
    RESERVATION {
        bigint reservation_id PK
        bigint booked_by_guest_id FK
        varchar status
    }
    RESERVATION_ROOM {
        bigint reservation_room_id PK
        bigint reservation_id FK
        bigint room_id FK
        date check_in_date
        date check_out_date
    }
    RESERVATION_GUEST {
        bigint reservation_id PK, FK
        bigint guest_id PK, FK
        boolean is_primary
    }
    RESERVATION_DISCOUNT {
        bigint reservation_id PK, FK
        bigint discount_id FK
        numeric discount_amount
    }
    STAY {
        bigint stay_id PK
        bigint reservation_id FK, UK
        bigint checked_in_by FK
        bigint checked_out_by FK
    }
    STAY_ROOM {
        bigint stay_room_id PK
        bigint stay_id FK
        bigint reservation_room_id FK
        bigint room_id FK
    }
    FOLIO {
        bigint folio_id PK
        bigint stay_id FK, UK
    }
    FOLIO_ITEM {
        bigint folio_item_id PK
        bigint folio_id FK
        varchar entry_type
        numeric unit_price
    }
    INVOICE {
        bigint invoice_id PK
        bigint folio_id FK
        varchar invoice_number UK
    }
    PAYMENT {
        bigint payment_id PK
        bigint invoice_id FK
        bigint recorded_by FK
        numeric amount
    }
    SERVICE {
        bigint service_id PK
        varchar name UK
        numeric unit_price
    }
    HOUSEKEEPING_TASK {
        bigint task_id PK
        bigint room_id FK
        bigint assigned_to FK
        varchar status
    }
    MAINTENANCE_TICKET {
        bigint ticket_id PK
        bigint room_id FK
        bigint reported_by FK
        bigint assigned_to FK
    }
    SERVICE_ORDER {
        bigint service_order_id PK
        bigint stay_room_id FK
        bigint assigned_to FK
    }
    SERVICE_ORDER_ITEM {
        bigint service_order_item_id PK
        bigint service_order_id FK
        bigint service_id FK
        bigint folio_item_id FK
    }
    GUEST_REVIEW {
        bigint review_id PK
        bigint stay_id FK
        bigint guest_id FK
        smallint rating
    }
    AUDIT_EVENT {
        bigint event_id PK
        bigint actor_user_id FK
        bigint reservation_id FK
        bigint service_order_id FK
    }

    ROOM_TYPE ||--o{ ROOM : classifies
    ROOM ||--o{ ROOM_AMENITY : has
    AMENITY ||--o{ ROOM_AMENITY : equips
    APP_USER ||--o{ USER_ROLE : receives
    ROLE ||--o{ USER_ROLE : grants
    APP_USER o|--o| GUEST : profile
    APP_USER ||--o| EMPLOYEE : profile
    GUEST ||--o{ RESERVATION : books
    RESERVATION ||--|{ RESERVATION_ROOM : contains
    ROOM ||--o{ RESERVATION_ROOM : reserved
    RESERVATION ||--o{ RESERVATION_GUEST : includes
    GUEST ||--o{ RESERVATION_GUEST : attends
    RESERVATION ||--o| RESERVATION_DISCOUNT : applies
    DISCOUNT ||--o{ RESERVATION_DISCOUNT : used_by
    RESERVATION ||--o| STAY : becomes
    EMPLOYEE ||--o{ STAY : checks_in
    EMPLOYEE ||--o{ STAY : checks_out
    STAY ||--|{ STAY_ROOM : assigns
    RESERVATION_ROOM o|--o{ STAY_ROOM : fulfills
    ROOM ||--o{ STAY_ROOM : occupies
    STAY ||--o| FOLIO : billed_by
    FOLIO ||--o{ FOLIO_ITEM : records
    FOLIO ||--o{ INVOICE : invoiced
    INVOICE ||--o{ PAYMENT : paid_by
    EMPLOYEE ||--o{ PAYMENT : records
    ROOM ||--o{ HOUSEKEEPING_TASK : cleaned_by_task
    EMPLOYEE o|--o{ HOUSEKEEPING_TASK : assigned
    ROOM ||--o{ MAINTENANCE_TICKET : has_ticket
    EMPLOYEE ||--o{ MAINTENANCE_TICKET : reports
    EMPLOYEE o|--o{ MAINTENANCE_TICKET : handles
    STAY_ROOM ||--o{ SERVICE_ORDER : requests
    EMPLOYEE o|--o{ SERVICE_ORDER : fulfills
    SERVICE_ORDER ||--|{ SERVICE_ORDER_ITEM : contains
    SERVICE ||--o{ SERVICE_ORDER_ITEM : ordered_service
    FOLIO_ITEM o|--o| SERVICE_ORDER_ITEM : billed_as
    STAY ||--o{ GUEST_REVIEW : reviewed
    GUEST ||--o{ GUEST_REVIEW : writes
    APP_USER o|--o{ AUDIT_EVENT : acts
    RESERVATION o|--o{ AUDIT_EVENT : concerns
    SERVICE_ORDER o|--o{ AUDIT_EVENT : concerns
```
`hotel` stores configuration for the single-hotel deployment and has no foreign keys to operational tables. `v_reservation_overview` is a read-only view, not a 29th business table.
`hotel` stores configuration for the single-hotel deployment and has no foreign keys to operational tables. `v_reservation_overview` is a read-only view, not a 29th business table.
