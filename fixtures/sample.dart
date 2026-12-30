// Dart sample
import 'dart:async';
import 'package:flutter/material.dart' show Widget, BuildContext, StatelessWidget;

/// A documented enum with `code`.
enum Status { idle, loading, done }

typedef Mapper<T, R> = R Function(T value);

abstract class Shape {
  const Shape();
  double get area;
  @override
  String toString() => '$runtimeType(area: ${area.toStringAsFixed(2)})';
}

mixin Named {
  String name = 'unnamed';
}

class Circle extends Shape with Named implements Comparable<Circle> {
  final double radius;
  static const double pi = 3.14159;
  late final int _id;

  Circle(this.radius, {String? name, int id = 0}) : assert(radius >= 0) {
    this.name = name ?? 'circle';
    _id = id;
  }

  factory Circle.unit() => Circle(1.0, name: 'unit');

  @override
  double get area => pi * radius * radius;

  @override
  int compareTo(Circle other) => radius.compareTo(other.radius);
}

extension ListSum on List<num> {
  num get sum => fold(0, (a, b) => a + b);
}

Future<List<T>> fetchAll<T extends Object>(Stream<T> source, {int limit = 10}) async {
  final items = <T>[];
  await for (final item in source) {
    if (items.length >= limit) break;
    items.add(item);
  }
  return items;
}

class Hello extends StatelessWidget {
  const Hello({super.key, required this.status});
  final Status status;

  @override
  Widget build(BuildContext context) {
    final label = switch (status) {
      Status.idle => 'Idle',
      Status.loading => 'Loading\u2026',
      Status.done => r'Done $raw',
    };
    throw UnimplementedError(label);
  }
}

void main(List<String> args) async {
  var shapes = [Circle(2), Circle.unit()]..sort();
  final Map<String, dynamic> json = {'a': 1, 'b': [true, null, 0xFF, 1.5e3]};
  for (final s in shapes) {
    print('$s ${s.name.toUpperCase()} ${json['a'] is int ? 'int' : 'other'}');
  }
  try {
    final result = await fetchAll(Stream.fromIterable([1, 2, 3]), limit: 2);
    print(result.cast<num>().sum);
  } on StateError catch (e, stack) {
    print('Error: $e\n$stack');
  } finally {
    print("""multi
line ${args.length}""");
  }
}
