CREATE TABLE join_request_read (
    member_id BIGINT NOT NULL,
    request_id BIGINT NOT NULL,
    read_at DATETIME(6) NOT NULL,
    PRIMARY KEY (member_id, request_id),
    CONSTRAINT fk_join_read_member FOREIGN KEY (member_id) REFERENCES circle_member(id) ON DELETE CASCADE,
    CONSTRAINT fk_join_read_request FOREIGN KEY (request_id) REFERENCES circle_join_request(id) ON DELETE CASCADE
);
