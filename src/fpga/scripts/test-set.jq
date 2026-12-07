length == 1 and (.[0] | type == "array" and length > 0 and length <= 128 and
  all(to_entries[]; .key == .value.vector_index and (.value |
    (.reset_before | type == "boolean") and
    (.din | type == "string" and test("\\A0x[0-3][0-9a-f]{2}\\z")) and
    (.steps | type == "number" and . == floor and . >= 0 and . <= 65535) and
    all(.expected_dout, .mask; type == "string" and test("\\A0x[0-3][0-9a-f]{4}\\z"))))
  and ($ARGS.named.published_kind as $kind |
    if $kind == null then true
    elif $kind == "combinational" or $kind == "sequential" then
      length >= 3 and all(.[];
        keys == ["din","expected_dout","mask","reset_before","steps","vector_index"]
        and .mask != "0x00000"
        and ($kind == "sequential" or (.steps == 0 and (.reset_before | not))))
    else false end))
